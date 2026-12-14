package tui

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/client"
	"github.com/ThanhThien334/MangaHub/internal/tui/screens"
)

type discussionSession struct {
	ctx      context.Context
	cancel   context.CancelFunc
	done     chan struct{}
	room     string
	token    string
	returnTo string
	mu       sync.Mutex
	client   *client.WSClient
	sending  bool
}

func (a *App) openGeneralDiscussion() {
	a.openDiscussion("general")
}

func (a *App) openDiscussion(room string) {
	if a.state.Token == "" {
		return
	}
	a.closeDiscussion(false)
	ctx, cancel := context.WithCancel(a.requestContext())
	session := &discussionSession{ctx: ctx, cancel: cancel, done: make(chan struct{}), room: room, token: a.state.Token, returnTo: a.current}
	view := screens.NewDiscussion(room, a.status, func(text string) {
		a.sendDiscussion(session, text)
	})
	a.discussion = session
	a.wsStatus = "CONNECTING"
	a.renderConnectionStatus()
	a.discussionView = view
	a.pages.AddPage("discussion", view, true, false)
	a.Navigate("discussion")
	a.ui.SetFocus(view.Input)
	a.discussionWorkers.Add(1)
	go a.runDiscussion(session, view)
}

func (a *App) closeDiscussion(returnTo bool) {
	session := a.discussion
	view := a.discussionView
	if session == nil && view == nil {
		return
	}
	a.discussion = nil
	a.wsStatus = ""
	a.renderConnectionStatus()
	a.discussionView = nil
	if session != nil {
		session.cancel()
		session.mu.Lock()
		ws := session.client
		session.client = nil
		session.mu.Unlock()
		if ws != nil {
			ws.Close()
		}
	}
	a.pages.RemovePage("discussion")
	if !returnTo || session == nil {
		return
	}
	a.Navigate(session.returnTo)
	switch session.returnTo {
	case "main":
		if a.main != nil {
			a.ui.SetFocus(a.main.Form)
		}
	case "details":
		if a.details != nil {
			a.ui.SetFocus(a.details.Discuss)
		}
	case "library":
		if a.personal != nil {
			a.ui.SetFocus(a.personal.view.table)
		}
	}
}

func (a *App) runDiscussion(session *discussionSession, view *screens.Discussion) {
	defer a.discussionWorkers.Done()
	defer close(session.done)
	delay := time.Second
	for session.ctx.Err() == nil {
		a.setDiscussionStatus(session, view, "reconnecting")
		ws, err := client.DialWebSocket(session.ctx, a.api.BaseURL, session.room, session.token)
		if err != nil {
			var handshake *client.WSHandshakeError
			if errors.As(err, &handshake) && handshake.StatusCode == http.StatusUnauthorized {
				a.Do(func() {
					if a.discussion == session {
						a.logout()
						a.login.SetMessage("Your session expired. Please log in again.", true)
					}
				})
				return
			}
			if !waitDiscussion(session.ctx, delay) {
				return
			}
			delay = nextDiscussionDelay(delay)
			continue
		}
		session.mu.Lock()
		session.client = ws
		session.mu.Unlock()
		connectedAt := time.Now()
		a.Do(func() {
			if a.discussion == session {
				view.SetStatus("connected")
				a.wsStatus = "CONNECTED"
				a.renderConnectionStatus()
				view.SetMessage("", false)
			}
		})
		connected := true
		for connected {
			select {
			case <-session.ctx.Done():
				connected = false
			case event, ok := <-ws.Events():
				if !ok || event.Type == "closed" {
					connected = false
					continue
				}
				a.Do(func() {
					if a.discussion == session {
						view.Append(event, a.state.User.Username)
					}
				})
			}
		}
		ws.Close()
		session.mu.Lock()
		if session.client == ws {
			session.client = nil
		}
		session.mu.Unlock()
		if session.ctx.Err() != nil {
			return
		}
		if time.Since(connectedAt) >= 10*time.Second {
			delay = time.Second
		}
		a.setDiscussionStatus(session, view, "reconnecting")
		if !waitDiscussion(session.ctx, delay) {
			return
		}
		delay = nextDiscussionDelay(delay)
	}
}

func (a *App) sendDiscussion(session *discussionSession, text string) {
	text = strings.TrimSpace(text)
	if text == "" {
		return
	}
	session.mu.Lock()
	ws := session.client
	if ws == nil || session.sending {
		session.mu.Unlock()
		if a.discussionView != nil {
			a.discussionView.SetMessage("Chat is reconnecting. Your draft was kept.", true)
		}
		return
	}
	session.sending = true
	session.mu.Unlock()
	go func() {
		err := ws.Send(text)
		session.mu.Lock()
		session.sending = false
		session.mu.Unlock()
		a.Do(func() {
			if a.discussion != session || a.discussionView == nil {
				return
			}
			if err != nil {
				a.discussionView.SetMessage("Message could not be sent. Your draft was kept.", true)
				return
			}
			if strings.TrimSpace(a.discussionView.Input.GetText()) == text {
				a.discussionView.Input.SetText("")
			}
			a.discussionView.SetMessage("", false)
		})
	}()
}

func (a *App) setDiscussionStatus(session *discussionSession, view *screens.Discussion, status string) {
	a.Do(func() {
		if a.discussion == session {
			view.SetStatus(status)
			a.wsStatus = strings.ToUpper(status)
			a.renderConnectionStatus()
		}
	})
}

func waitDiscussion(ctx context.Context, delay time.Duration) bool {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

func nextDiscussionDelay(delay time.Duration) time.Duration {
	delay *= 2
	if delay > 15*time.Second {
		return 15 * time.Second
	}
	return delay
}
