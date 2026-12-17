package httpapi

import (
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/auth"
	"github.com/gin-gonic/gin"
)

const webSessionCookie = "mangahub_web_session"

func isWebSessionRequest(c *gin.Context) bool {
	site := c.GetHeader("Sec-Fetch-Site")
	return c.GetHeader("X-MangaHub-Web-Session") == "1" && (site == "" || site == "same-origin")
}

func setWebSession(c *gin.Context, token string, age int) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: webSessionCookie, Value: token, Path: "/api/auth/session",
		MaxAge: age, HttpOnly: true, SameSite: http.SameSiteStrictMode,
		Secure: c.Request.TLS != nil || c.GetHeader("X-Forwarded-Proto") == "https",
	})
	c.Header("Cache-Control", "no-store")
}

func (h *authHandler) restoreWebSession(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if !isWebSessionRequest(c) {
		writeError(c, http.StatusForbidden, "forbidden", "web session request required")
		return
	}
	cookie, err := c.Request.Cookie(webSessionCookie)
	if err != nil {
		c.Status(http.StatusNoContent)
		return
	}
	claims, err := auth.ParseToken(cookie.Value, h.secret)
	if err != nil || claims.ExpiresAt == nil || !time.Now().Before(claims.ExpiresAt.Time) {
		setWebSession(c, "", -1)
		c.Status(http.StatusNoContent)
		return
	}
	user, err := h.users.UserByID(c.Request.Context(), claims.Subject)
	if errors.Is(err, sql.ErrNoRows) {
		setWebSession(c, "", -1)
		c.Status(http.StatusNoContent)
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "internal", "could not restore session")
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": cookie.Value, "user": publicUser(user)})
}

func (h *authHandler) removeWebSession(c *gin.Context) {
	if !isWebSessionRequest(c) {
		writeError(c, http.StatusForbidden, "forbidden", "web session request required")
		return
	}
	setWebSession(c, "", -1)
	c.Status(http.StatusNoContent)
}
