package client

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestDialWebSocketSendsRoomAndBearerAndReceivesMessages(t *testing.T) {
	upgrader := websocket.Upgrader{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/ws" || r.URL.Query().Get("room") != "manga-001" {
			t.Errorf("request URL = %s", r.URL.String())
		}
		if r.Header.Get("Authorization") != "Bearer token-value" {
			t.Errorf("Authorization = %q", r.Header.Get("Authorization"))
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		var incoming map[string]string
		if err := conn.ReadJSON(&incoming); err != nil {
			t.Errorf("read message: %v", err)
			return
		}
		if incoming["type"] != "chat" || incoming["room"] != "manga-001" || incoming["text"] != "hello" {
			t.Errorf("incoming = %#v", incoming)
		}
		_ = conn.WriteJSON(ChatEvent{Type: "chat", Room: "manga-001", User: "alice", Text: "hello", TS: "2026-12-14T12:00:00Z"})
	}))
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	client, err := DialWebSocket(ctx, server.URL, "manga-001", "token-value")
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	if err := client.Send("hello"); err != nil {
		t.Fatal(err)
	}
	select {
	case event := <-client.Events():
		if event.Type != "chat" || event.User != "alice" || event.Text != "hello" {
			t.Fatalf("event = %+v", event)
		}
	case <-ctx.Done():
		t.Fatal("timed out waiting for chat event")
	}
}

func TestDialWebSocketReportsHandshakeStatusAndConvertsHTTPS(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}))
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_, err := DialWebSocket(ctx, server.URL, "general", "bad")
	var handshake *WSHandshakeError
	if !errors.As(err, &handshake) || handshake.StatusCode != http.StatusUnauthorized {
		t.Fatalf("error = %v", err)
	}
	if _, err := DialWebSocket(ctx, "ftp://example.test", "general", "token"); err == nil {
		t.Fatal("unsupported API scheme was accepted")
	}
}

func TestWSClientCloseStopsEventReader(t *testing.T) {
	upgrader := websocket.Upgrader{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err == nil {
			defer conn.Close()
			_, _, _ = conn.ReadMessage()
		}
	}))
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	client, err := DialWebSocket(ctx, server.URL, "general", "token")
	if err != nil {
		t.Fatal(err)
	}
	client.Close()
	select {
	case _, ok := <-client.Events():
		if ok {
			for range client.Events() {
			}
		}
	case <-ctx.Done():
		t.Fatal("client reader did not stop after close")
	}
}
