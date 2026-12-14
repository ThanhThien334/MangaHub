package chat

import (
	"encoding/json"
	"net"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gorilla/websocket"
)

const (
	maxConnections     = 256
	maxRoomConnections = 64
	maxRooms           = 256
	clientQueueSize    = 32
	maxMessageRunes    = 500
	maxFrameSize       = 4096
	pongWait           = 60 * time.Second
	pingPeriod         = 30 * time.Second
	writeWait          = 10 * time.Second
)

type Message struct {
	Type string `json:"type"`
	Room string `json:"room"`
	User string `json:"user,omitempty"`
	Text string `json:"text"`
	TS   string `json:"ts,omitempty"`
}

type InboundMessage struct {
	Type string `json:"type"`
	Room string `json:"room"`
	Text string `json:"text"`
}

type Reservation struct {
	hub  *Hub
	room string
	done bool
}

type Hub struct {
	mu           sync.Mutex
	rooms        map[string]map[*Client]struct{}
	reservations map[string]int
	total        int
	reserved     int
	closing      bool
	workers      sync.WaitGroup
}

type Client struct {
	hub      *Hub
	conn     *websocket.Conn
	room     string
	user     string
	expires  time.Time
	send     chan []byte
	control  chan controlFrame
	done     chan struct{}
	closeOne sync.Once
}

type controlFrame struct {
	kind int
	data []byte
}

func NewHub() *Hub {
	return &Hub{rooms: make(map[string]map[*Client]struct{}), reservations: make(map[string]int)}
}

func (h *Hub) Reserve(room string) (*Reservation, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closing || h.total+h.reserved >= maxConnections {
		return nil, false
	}
	if _, ok := h.rooms[room]; !ok && h.reservations[room] == 0 {
		roomCount := len(h.rooms)
		for reservedRoom := range h.reservations {
			if _, active := h.rooms[reservedRoom]; !active {
				roomCount++
			}
		}
		if roomCount >= maxRooms {
			return nil, false
		}
	}
	if len(h.rooms[room])+h.reservations[room] >= maxRoomConnections {
		return nil, false
	}
	h.reservations[room]++
	h.reserved++
	return &Reservation{hub: h, room: room}, true
}

func (h *Hub) Cancel(reservation *Reservation) {
	h.mu.Lock()
	h.releaseReservation(reservation)
	h.mu.Unlock()
}

func (h *Hub) Register(reservation *Reservation, conn *websocket.Conn, username string, expires time.Time) bool {
	h.mu.Lock()
	h.releaseReservation(reservation)
	if h.closing {
		h.mu.Unlock()
		_ = conn.Close()
		return false
	}
	client := &Client{
		hub: h, conn: conn, room: reservation.room, user: username, expires: expires,
		send: make(chan []byte, clientQueueSize), control: make(chan controlFrame, 4), done: make(chan struct{}),
	}
	if h.rooms[client.room] == nil {
		h.rooms[client.room] = make(map[*Client]struct{})
	}
	h.rooms[client.room][client] = struct{}{}
	h.total++
	h.workers.Add(2)
	h.mu.Unlock()
	client.broadcast(Message{Type: "system", Room: client.room, User: username, Text: username + " joined", TS: time.Now().UTC().Format(time.RFC3339)})
	go client.writePump()
	go client.readPump()
	return true
}

func (h *Hub) Close() {
	h.mu.Lock()
	if h.closing {
		h.mu.Unlock()
		h.workers.Wait()
		return
	}
	h.closing = true
	clients := make([]*Client, 0, h.total)
	for _, room := range h.rooms {
		for client := range room {
			clients = append(clients, client)
		}
	}
	h.mu.Unlock()
	for _, client := range clients {
		client.stop()
	}
	h.workers.Wait()
}

func (h *Hub) Counts() (int, int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.total, len(h.rooms)
}

func (h *Hub) releaseReservation(reservation *Reservation) {
	if reservation == nil || reservation.hub != h || reservation.done {
		return
	}
	reservation.done = true
	h.reserved--
	h.reservations[reservation.room]--
	if h.reservations[reservation.room] == 0 {
		delete(h.reservations, reservation.room)
	}
}

func (c *Client) readPump() {
	defer c.hub.workers.Done()
	defer c.hub.remove(c)
	c.conn.SetReadLimit(maxFrameSize)
	_ = c.conn.SetReadDeadline(c.deadline())
	c.conn.SetPongHandler(func(string) error {
		return c.conn.SetReadDeadline(c.deadline())
	})
	c.conn.SetPingHandler(func(payload string) error {
		select {
		case c.control <- controlFrame{kind: websocket.PongMessage, data: []byte(payload)}:
			return nil
		case <-c.done:
			return net.ErrClosed
		default:
			return net.ErrClosed
		}
	})
	c.conn.SetCloseHandler(func(code int, text string) error {
		select {
		case c.control <- controlFrame{kind: websocket.CloseMessage, data: websocket.FormatCloseMessage(code, "")}:
			return &websocket.CloseError{Code: code, Text: text}
		case <-c.done:
			return net.ErrClosed
		default:
			return net.ErrClosed
		}
	})
	for {
		kind, data, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		if kind != websocket.TextMessage {
			c.sendError("invalid_message", "text messages are required")
			continue
		}
		var input InboundMessage
		if err := json.Unmarshal(data, &input); err != nil {
			c.sendError("invalid_message", "message must be valid JSON")
			continue
		}
		text, code, message := validateMessage(input, c.room)
		if code != "" {
			c.sendError(code, message)
			continue
		}
		c.broadcast(Message{Type: "chat", Room: c.room, User: c.user, Text: text, TS: time.Now().UTC().Format(time.RFC3339)})
	}
}

func (c *Client) writePump() {
	defer c.hub.workers.Done()
	defer c.conn.Close()
	ticker := time.NewTicker(pingPeriod)
	defer ticker.Stop()
	for {
		select {
		case <-c.done:
			_ = c.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""), time.Now().Add(writeWait))
			return
		default:
		}
		select {
		case <-c.done:
			_ = c.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""), time.Now().Add(writeWait))
			return
		case control := <-c.control:
			if err := c.conn.WriteControl(control.kind, control.data, time.Now().Add(writeWait)); err != nil {
				c.hub.remove(c)
				return
			}
		case data := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.TextMessage, data); err != nil {
				c.hub.remove(c)
				return
			}
		case <-ticker.C:
			if !time.Now().Before(c.expires) {
				c.hub.remove(c)
				return
			}
			if err := c.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(writeWait)); err != nil {
				c.hub.remove(c)
				return
			}
		}
	}
}

func (c *Client) deadline() time.Time {
	deadline := time.Now().Add(pongWait)
	if c.expires.Before(deadline) {
		return c.expires
	}
	return deadline
}

func (c *Client) broadcast(message Message) {
	data, err := json.Marshal(message)
	if err != nil {
		return
	}
	c.hub.broadcast(c.room, data)
}

func (c *Client) sendError(code, message string) {
	data, err := json.Marshal(struct {
		Type    string `json:"type"`
		Code    string `json:"code"`
		Message string `json:"message"`
	}{Type: "error", Code: code, Message: message})
	if err != nil {
		return
	}
	select {
	case c.send <- data:
	default:
		c.hub.remove(c)
	}
}

func (h *Hub) broadcast(room string, data []byte) {
	h.mu.Lock()
	peers := make([]*Client, 0, len(h.rooms[room]))
	for client := range h.rooms[room] {
		select {
		case client.send <- data:
		default:
			peers = append(peers, client)
		}
	}
	h.mu.Unlock()
	for _, client := range peers {
		client.stop()
	}
}

func (h *Hub) remove(client *Client) {
	removed := false
	h.mu.Lock()
	if members := h.rooms[client.room]; members != nil {
		if _, ok := members[client]; ok {
			delete(members, client)
			h.total--
			removed = true
			if len(members) == 0 {
				delete(h.rooms, client.room)
			}
		}
	}
	closing := h.closing
	h.mu.Unlock()
	client.stop()
	if removed && !closing {
		client.broadcast(Message{Type: "system", Room: client.room, User: client.user, Text: client.user + " left", TS: time.Now().UTC().Format(time.RFC3339)})
	}
}

func (c *Client) stop() {
	c.closeOne.Do(func() {
		close(c.done)
	})
}

func validateMessage(input InboundMessage, room string) (string, string, string) {
	if input.Type != "chat" {
		return "", "invalid_type", "message type must be chat"
	}
	if input.Room != room {
		return "", "invalid_room", "message room does not match this connection"
	}
	text := strings.TrimSpace(input.Text)
	if text == "" {
		return "", "invalid_text", "message text cannot be blank"
	}
	if utf8.RuneCountInString(text) > maxMessageRunes {
		return "", "message_too_long", "message text cannot exceed 500 characters"
	}
	for _, r := range text {
		if unicode.IsControl(r) {
			return "", "invalid_text", "message text cannot contain control characters"
		}
	}
	return text, "", ""
}
