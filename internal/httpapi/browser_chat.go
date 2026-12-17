package httpapi

import (
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"sync"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/auth"
	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

const browserTicketPrefix = "mangahub.ticket."
const browserChatProtocol = "mangahub.chat"

type browserChatTicket struct {
	claims auth.Claims
	room   string
	until  time.Time
}

type browserChatTickets struct {
	mu    sync.Mutex
	items map[string]browserChatTicket
}

func (h *chatHandler) issueTicket(c *gin.Context) {
	claims, ok := bearerClaims(c.GetHeader("Authorization"), h.secret)
	if !ok {
		writeChatError(c, http.StatusUnauthorized, "unauthorized", "authentication required")
		return
	}
	if h.hub == nil {
		writeChatError(c, http.StatusServiceUnavailable, "service_unavailable", "chat service is unavailable")
		return
	}
	var body struct {
		Room string `json:"room"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024)
	if err := c.ShouldBindJSON(&body); err != nil || !validRoom(body.Room) {
		writeChatError(c, http.StatusBadRequest, "invalid_request", "a valid room is required")
		return
	}

	var random [32]byte
	if _, err := rand.Read(random[:]); err != nil {
		writeChatError(c, http.StatusInternalServerError, "internal_error", "could not issue chat ticket")
		return
	}
	ticket := base64.RawURLEncoding.EncodeToString(random[:])
	now := time.Now()
	h.tickets.mu.Lock()
	for key, entry := range h.tickets.items {
		if !now.Before(entry.until) {
			delete(h.tickets.items, key)
		}
	}
	if len(h.tickets.items) >= 512 {
		h.tickets.mu.Unlock()
		writeChatError(c, http.StatusServiceUnavailable, "capacity_exceeded", "chat is busy")
		return
	}
	h.tickets.items[ticket] = browserChatTicket{claims, body.Room, minTime(now.Add(20*time.Second), claims.ExpiresAt.Time)}
	h.tickets.mu.Unlock()
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"ticket": ticket})
}

func (h *chatHandler) browserClaims(c *gin.Context, room string) (auth.Claims, bool) {
	if c.GetHeader("Origin") == "" || !sameOriginOrNative(c.Request) {
		return auth.Claims{}, false
	}
	protocols := websocket.Subprotocols(c.Request)
	if len(protocols) != 2 || protocols[0] != browserChatProtocol || len(protocols[1]) != len(browserTicketPrefix)+43 || protocols[1][:len(browserTicketPrefix)] != browserTicketPrefix {
		return auth.Claims{}, false
	}
	key := protocols[1][len(browserTicketPrefix):]
	h.tickets.mu.Lock()
	entry, ok := h.tickets.items[key]
	if ok && entry.room == room {
		delete(h.tickets.items, key)
	}
	h.tickets.mu.Unlock()
	return entry.claims, ok && entry.room == room && time.Now().Before(entry.until)
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}
