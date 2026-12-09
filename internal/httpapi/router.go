package httpapi

import (
	"net/http"

	"github.com/ThanhThien334/MangaHub/internal/auth"
	"github.com/ThanhThien334/MangaHub/internal/db"
	"github.com/gin-gonic/gin"
)

func NewRouter(store *db.Store, jwtSecret string) *gin.Engine {
	router := gin.New()
	router.Use(gin.Recovery())
	router.GET("/api/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "service": "api"})
	})

	handler := &authHandler{users: store, secret: jwtSecret}
	router.POST("/api/auth/register", handler.register)
	router.POST("/api/auth/login", handler.login)
	router.GET("/api/me", auth.RequireAuth(jwtSecret), handler.me)
	return router
}
