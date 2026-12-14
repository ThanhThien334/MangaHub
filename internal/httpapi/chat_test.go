package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/auth"
	"github.com/ThanhThien334/MangaHub/internal/chat"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/gorilla/websocket"
)

const chatTestSecret = "chat-test-secret"

func newChatTestServer(t *testing.T) (*httptest.Server, *chat.Hub) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	router := gin.New()
	hub := chat.NewHub()
	registerChatRoutes(router, chatTestSecret, hub)
	server := httptest.NewServer(router)
	t.Cleanup(func() {
		server.Close()
		hub.Close()
	})
	return server, hub
}

func chatToken(t *testing.T, userID, username string) string {
	t.Helper()
	token, err := auth.NewToken(userID, username, chatTestSecret)
	if err != nil {
		t.Fatal(err)
	}
	return token
}

func dialChat(t *testing.T, server, room, token string) *websocket.Conn {
	t.Helper()
	endpoint := "ws" + strings.TrimPrefix(server, "http") + "/ws?" + url.Values{"room": []string{room}}.Encode()
	header := http.Header{"Authorization": []string{"Bearer " + token}}
	conn, response, err := websocket.DefaultDialer.Dial(endpoint, header)
	if err != nil {
		if response != nil {
			response.Body.Close()
		}
		t.Fatalf("dial WebSocket: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func readChatEvent(t *testing.T, conn *websocket.Conn) map[string]any {
	t.Helper()
	conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	var event map[string]any
	if err := conn.ReadJSON(&event); err != nil {
		t.Fatalf("read event: %v", err)
	}
	return event
}

func TestChatRoomsAuthenticateAndPreventSpoofing(t *testing.T) {
	server, _ := newChatTestServer(t)
	alice := dialChat(t, server.URL, "general", chatToken(t, "alice-id", "alice"))
	if got := readChatEvent(t, alice)["type"]; got != "system" {
		t.Fatalf("first event type = %v", got)
	}
	bob := dialChat(t, server.URL, "general", chatToken(t, "bob-id", "bob"))
	readChatEvent(t, alice)
	readChatEvent(t, bob)
	charlie := dialChat(t, server.URL, "manga-001", chatToken(t, "charlie-id", "charlie"))
	readChatEvent(t, charlie)
	if err := alice.WriteJSON(map[string]any{"type": "chat", "room": "general", "user": "charlie", "text": "hello"}); err != nil {
		t.Fatal(err)
	}
	for name, conn := range map[string]*websocket.Conn{"alice": alice, "bob": bob} {
		event := readChatEvent(t, conn)
		if event["type"] != "chat" || event["user"] != "alice" || event["text"] != "hello" {
			t.Fatalf("%s received unexpected event: %#v", name, event)
		}
	}
	charlie.SetReadDeadline(time.Now().Add(100 * time.Millisecond))
	_, _, err := charlie.ReadMessage()
	var netErr interface{ Timeout() bool }
	if !errors.As(err, &netErr) || !netErr.Timeout() {
		t.Fatalf("different room read error = %v, want timeout", err)
	}
}

func TestChatRejectsHandshakeAndInvalidMessages(t *testing.T) {
	server, _ := newChatTestServer(t)
	valid := chatToken(t, "alice-id", "alice")
	expired, err := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.Claims{
		Username: "expired",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "expired-id",
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(-time.Minute)),
		},
	}).SignedString([]byte(chatTestSecret))
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name, room, token string
		wantStatus        int
	}{
		{name: "missing token", room: "general", wantStatus: http.StatusUnauthorized},
		{name: "expired token", room: "general", token: expired, wantStatus: http.StatusUnauthorized},
		{name: "invalid room", room: "../general", token: valid, wantStatus: http.StatusBadRequest},
	} {
		t.Run(test.name, func(t *testing.T) {
			endpoint := "ws" + strings.TrimPrefix(server.URL, "http") + "/ws?" + url.Values{"room": []string{test.room}}.Encode()
			header := make(http.Header)
			if test.token != "" {
				header.Set("Authorization", "Bearer "+test.token)
			}
			conn, response, err := websocket.DefaultDialer.Dial(endpoint, header)
			if conn != nil {
				conn.Close()
			}
			if err == nil || response == nil || response.StatusCode != test.wantStatus {
				t.Fatalf("dial status/error = %v, %v; want HTTP %d", response, err, test.wantStatus)
			}
			response.Body.Close()
		})
	}
	conn := dialChat(t, server.URL, "general", valid)
	readChatEvent(t, conn)
	invalid := []string{
		`{"type":"chat","room":"general","text":"  "}`,
		`{"type":"chat","room":"elsewhere","text":"wrong room"}`,
		`{"type":"unknown","room":"general","text":"wrong type"}`,
		`{"type":"chat","room":"general","text":"line\nbreak"}`,
		`{"type":"chat","room":"general","text":"` + strings.Repeat("x", 501) + `"}`,
		`{`,
	}
	for _, payload := range invalid {
		if err := conn.WriteMessage(websocket.TextMessage, []byte(payload)); err != nil {
			t.Fatal(err)
		}
		event := readChatEvent(t, conn)
		if event["type"] != "error" {
			t.Fatalf("invalid message response = %#v", event)
		}
	}
	if err := conn.WriteMessage(websocket.TextMessage, []byte(strings.Repeat("x", 4097))); err != nil {
		t.Fatal(err)
	}
	conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	_, _, err = conn.ReadMessage()
	closeErr := new(websocket.CloseError)
	if !errors.As(err, &closeErr) || closeErr.Code != websocket.CloseMessageTooBig {
		t.Fatalf("oversized frame close = %v, want %d", err, websocket.CloseMessageTooBig)
	}
}

func TestChatOriginAndHubCleanup(t *testing.T) {
	server, hub := newChatTestServer(t)
	token := chatToken(t, "alice-id", "alice")
	endpoint := "ws" + strings.TrimPrefix(server.URL, "http") + "/ws?room=general"
	header := http.Header{"Authorization": []string{"Bearer " + token}, "Origin": []string{"http://evil.example"}}
	conn, response, err := websocket.DefaultDialer.Dial(endpoint, header)
	if conn != nil {
		conn.Close()
	}
	if err == nil || response == nil || response.StatusCode != http.StatusForbidden {
		t.Fatalf("cross-origin handshake = %v, %v", response, err)
	}
	response.Body.Close()
	conn = dialChat(t, server.URL, "manga-001", token)
	readChatEvent(t, conn)
	conn.Close()
	deadline := time.Now().Add(2 * time.Second)
	for {
		clients, rooms := hub.Counts()
		if clients == 0 && rooms == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("hub retained clients=%d rooms=%d", clients, rooms)
		}
		time.Sleep(time.Millisecond)
	}
}

func TestChatClientLimitIsEnforced(t *testing.T) {
	hub := chat.NewHub()
	for i := 0; i < 64; i++ {
		if _, ok := hub.Reserve("room"); !ok {
			t.Fatalf("reservation %d rejected", i)
		}
	}
	if _, ok := hub.Reserve("room"); ok {
		t.Fatal("reservation over room capacity succeeded")
	}
	hub.Close()
}

func TestChatHTTPErrorShape(t *testing.T) {
	server, _ := newChatTestServer(t)
	response, err := http.Get(server.URL + "/ws?room=general")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var body map[string]map[string]string
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusUnauthorized || body["error"]["code"] != "unauthorized" {
		t.Fatalf("response = %d %#v", response.StatusCode, body)
	}
}
