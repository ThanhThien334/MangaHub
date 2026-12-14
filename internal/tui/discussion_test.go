package tui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/client"
	"github.com/ThanhThien334/MangaHub/internal/tui/screens"
	"github.com/gdamore/tcell/v2"
	"github.com/gorilla/websocket"
	"github.com/rivo/tview"
)

func TestDiscussionTUISendsAndDisplaysLiveMessages(t *testing.T) {
	upgrader := websocket.Upgrader{}
	received := make(chan map[string]string, 1)
	connections := make(chan int, 4)
	closeFirst := make(chan struct{})
	var closeFirstOnce sync.Once
	releaseFirst := func() { closeFirstOnce.Do(func() { close(closeFirst) }) }
	defer releaseFirst()
	var attempts atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/ws" {
			w.WriteHeader(http.StatusOK)
			return
		}
		if r.Header.Get("Authorization") != "Bearer test-token" || r.URL.Query().Get("room") != "general" {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		attempt := int(attempts.Add(1))
		connections <- attempt
		if attempt == 1 {
			<-closeFirst
			return
		}
		var message map[string]string
		if err := conn.ReadJSON(&message); err != nil {
			return
		}
		received <- message
		_ = conn.WriteJSON(client.ChatEvent{Type: "chat", Room: "general", User: "reader", Text: message["text"], TS: time.Now().UTC().Format(time.RFC3339)})
		_, _, _ = conn.ReadMessage()
	}))
	t.Cleanup(server.Close)
	app, screen := runMangaTestUI(t, server.URL)
	postMangaKey(t, screen, tcell.KeyEscape, 0)
	runOnMangaUI(t, app, func() bool {
		app.ui.SetFocus(app.main.Form.GetButton(2))
		return true
	})
	postMangaKey(t, screen, tcell.KeyEnter, 0)
	assertUIEventually(t, app, func() bool {
		return app.current == "discussion" && app.discussionView != nil && app.discussionView.Status.GetText(true) == "WS: connected"
	})
	select {
	case attempt := <-connections:
		if attempt != 1 {
			t.Fatalf("first connection attempt = %d", attempt)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("initial WebSocket connection was not observed")
	}
	releaseFirst()
	assertUIEventually(t, app, func() bool { return attempts.Load() >= 2 && app.discussionView.Status.GetText(true) == "WS: connected" })
	runOnMangaUI(t, app, func() bool {
		app.discussionView.Input.SetText("hello from TUI")
		app.ui.SetFocus(app.discussionView.Input)
		return true
	})
	postMangaKey(t, screen, tcell.KeyF1, 0)
	assertUIEventually(t, app, func() bool {
		name, _ := app.pages.GetFrontPage()
		return name == "help" && app.discussionView.Input.GetText() == "hello from TUI"
	})
	postMangaKey(t, screen, tcell.KeyEscape, 0)
	assertUIEventually(t, app, func() bool {
		return app.helpFocus == nil && app.ui.GetFocus() == app.discussionView.Input &&
			strings.Contains(app.status.GetText(true), "WS: CONNECTED")
	})
	postMangaKey(t, screen, tcell.KeyEnter, 0)
	select {
	case message := <-received:
		if message["type"] != "chat" || message["room"] != "general" || message["text"] != "hello from TUI" {
			t.Fatalf("outgoing message = %#v", message)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("TUI did not send chat message")
	}
	select {
	case attempt := <-connections:
		if attempt != 2 {
			t.Fatalf("reconnected attempt = %d", attempt)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("TUI did not reconnect")
	}
	assertUIEventually(t, app, func() bool {
		return strings.Contains(app.discussionView.History.GetText(true), "hello from TUI") && app.discussionView.Input.GetText() == ""
	})
	postMangaKey(t, screen, tcell.KeyEscape, 0)
	assertUIEventually(t, app, func() bool { return app.current == "main" && app.discussion == nil })
}

func TestDiscussionMessageEscaping(t *testing.T) {
	discussion := newTestDiscussionView()
	discussion.Append(client.ChatEvent{Type: "chat", Room: "general", User: "[red]bad", Text: "[red]screen", TS: "2026-12-14T12:00:00Z"}, "reader")
	text := discussion.History.GetText(false)
	if !strings.Contains(text, "[red[]bad") || !strings.Contains(text, "[red[]screen") {
		t.Fatalf("untrusted message was not escaped: %q", text)
	}
}

func newTestDiscussionView() *screens.Discussion {
	return screens.NewDiscussion("general", tview.NewTextView(), func(string) {})
}
