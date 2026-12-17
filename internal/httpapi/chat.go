package httpapi

import (
	"net/http"
	"net/url"
	"strings"

	"github.com/ThanhThien334/MangaHub/internal/auth"
	"github.com/ThanhThien334/MangaHub/internal/chat"
	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

type chatHandler struct {
	hub      *chat.Hub
	secret   string
	upgrader websocket.Upgrader
	tickets  browserChatTickets
}

func registerChatRoutes(router *gin.Engine, secret string, hub *chat.Hub) {
	handler := &chatHandler{
		hub:      hub,
		secret:   secret,
		upgrader: websocket.Upgrader{CheckOrigin: sameOriginOrNative},
		tickets:  browserChatTickets{items: make(map[string]browserChatTicket)},
	}
	router.GET("/ws", handler.connect)
	router.POST("/api/discussion/ticket", handler.issueTicket)
	router.GET("/api/discussion/ws", handler.connectBrowser)
}

func (h *chatHandler) connectBrowser(c *gin.Context) {
	room := c.Query("room")
	claims, ok := h.browserClaims(c, room)
	if !ok {
		writeChatError(c, http.StatusUnauthorized, "unauthorized", "chat ticket is invalid or expired")
		return
	}
	h.upgrade(c, claims, true)
}

func (h *chatHandler) connect(c *gin.Context) {
	claims, ok := bearerClaims(c.GetHeader("Authorization"), h.secret)
	if !ok {
		writeChatError(c, http.StatusUnauthorized, "unauthorized", "authentication required")
		return
	}
	h.upgrade(c, claims, false)
}

func (h *chatHandler) upgrade(c *gin.Context, claims auth.Claims, browser bool) {
	roomValues, ok := c.Request.URL.Query()["room"]
	if !ok || len(roomValues) != 1 || !validRoom(roomValues[0]) {
		writeChatError(c, http.StatusBadRequest, "invalid_request", "a valid room is required")
		return
	}
	if h.hub == nil {
		writeChatError(c, http.StatusServiceUnavailable, "service_unavailable", "chat service is unavailable")
		return
	}
	reservation, ok := h.hub.Reserve(roomValues[0])
	if !ok {
		writeChatError(c, http.StatusServiceUnavailable, "capacity_exceeded", "chat room is at capacity")
		return
	}
	upgrader := h.upgrader
	if browser {
		upgrader.Subprotocols = []string{browserChatProtocol}
	}
	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		h.hub.Cancel(reservation)
		return
	}
	if !h.hub.Register(reservation, conn, claims.Username, claims.ExpiresAt.Time) {
		return
	}
}

func bearerClaims(header, secret string) (auth.Claims, bool) {
	parts := strings.Fields(header)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return auth.Claims{}, false
	}
	claims, err := auth.ParseToken(parts[1], secret)
	return claims, err == nil && claims.Username != "" && claims.ExpiresAt != nil
}

func validRoom(room string) bool {
	if room == "general" {
		return true
	}
	if len(room) == 0 || len(room) > 64 || !isASCIIAlphaNumeric(room[0]) {
		return false
	}
	for i := 1; i < len(room); i++ {
		ch := room[i]
		if !isASCIIAlphaNumeric(ch) && ch != '_' && ch != '-' && ch != '.' && ch != ':' {
			return false
		}
	}
	return true
}

func isASCIIAlphaNumeric(ch byte) bool {
	return ch >= 'a' && ch <= 'z' || ch >= 'A' && ch <= 'Z' || ch >= '0' && ch <= '9'
}

func sameOriginOrNative(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.User != nil || parsed.Host == "" || parsed.RawQuery != "" || parsed.Fragment != "" {
		return false
	}
	if parsed.Path != "" && parsed.Path != "/" {
		return false
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	return strings.EqualFold(parsed.Scheme, scheme) && strings.EqualFold(parsed.Host, r.Host)
}

func writeChatError(c *gin.Context, status int, code, message string) {
	c.AbortWithStatusJSON(status, gin.H{"error": gin.H{"code": code, "message": message}})
}
