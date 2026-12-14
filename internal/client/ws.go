package client

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type ChatEvent struct {
	Type    string `json:"type"`
	Room    string `json:"room"`
	User    string `json:"user"`
	Text    string `json:"text"`
	TS      string `json:"ts"`
	Code    string `json:"code"`
	Message string `json:"message"`
	Err     error  `json:"-"`
}

type WSHandshakeError struct {
	StatusCode int
}

func (e *WSHandshakeError) Error() string {
	return fmt.Sprintf("WebSocket handshake returned HTTP %d", e.StatusCode)
}

type WSClient struct {
	conn   *websocket.Conn
	room   string
	events chan ChatEvent
	ctx    context.Context
	cancel context.CancelFunc
	mu     sync.Mutex
	closed sync.Once
}

func DialWebSocket(ctx context.Context, baseURL, room, token string) (*WSClient, error) {
	endpoint, err := url.Parse(strings.TrimRight(baseURL, "/"))
	if err != nil {
		return nil, fmt.Errorf("parse API URL: %w", err)
	}
	switch endpoint.Scheme {
	case "http":
		endpoint.Scheme = "ws"
	case "https":
		endpoint.Scheme = "wss"
	default:
		return nil, fmt.Errorf("API URL must use HTTP or HTTPS")
	}
	endpoint.Path = "/ws"
	endpoint.RawQuery = url.Values{"room": []string{room}}.Encode()
	header := http.Header{"Authorization": []string{"Bearer " + token}}
	conn, response, err := (&websocket.Dialer{HandshakeTimeout: 5 * time.Second}).DialContext(ctx, endpoint.String(), header)
	if err != nil {
		if response != nil {
			defer response.Body.Close()
			return nil, &WSHandshakeError{StatusCode: response.StatusCode}
		}
		return nil, err
	}
	conn.SetReadLimit(4096)
	clientCtx, cancel := context.WithCancel(ctx)
	client := &WSClient{conn: conn, room: room, events: make(chan ChatEvent, 32), ctx: clientCtx, cancel: cancel}
	go client.readPump()
	return client, nil
}

func (c *WSClient) Events() <-chan ChatEvent {
	return c.events
}

func (c *WSClient) Send(text string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.ctx.Err() != nil {
		return c.ctx.Err()
	}
	_ = c.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return c.conn.WriteJSON(struct {
		Type string `json:"type"`
		Room string `json:"room"`
		Text string `json:"text"`
	}{Type: "chat", Room: c.room, Text: text})
}

func (c *WSClient) Close() {
	c.closed.Do(func() {
		c.cancel()
		_ = c.conn.Close()
	})
}

func (c *WSClient) readPump() {
	defer close(c.events)
	defer c.Close()
	for {
		_, data, err := c.conn.ReadMessage()
		if err != nil {
			if c.ctx.Err() == nil {
				c.emit(ChatEvent{Type: "closed", Err: err})
			}
			return
		}
		var event ChatEvent
		if err := json.Unmarshal(data, &event); err != nil {
			c.emit(ChatEvent{Type: "error", Code: "invalid_message", Message: "Received an invalid server message."})
			continue
		}
		c.emit(event)
	}
}

func (c *WSClient) emit(event ChatEvent) {
	select {
	case c.events <- event:
	case <-c.ctx.Done():
	}
}
