package httpapi

import (
	"database/sql"
	"errors"
	"net/http"
	"net/mail"
	"regexp"
	"strings"

	"github.com/ThanhThien334/MangaHub/internal/auth"
	"github.com/ThanhThien334/MangaHub/internal/db"
	"github.com/gin-gonic/gin"
)

var usernamePattern = regexp.MustCompile(`^[A-Za-z0-9_]{3,32}$`)
var dummyPasswordHash = func() string {
	hash, err := auth.HashPassword("not-a-real-account-password")
	if err != nil {
		panic(err)
	}
	return hash
}()

type authHandler struct {
	users  *db.Store
	secret string
}

type registerRequest struct {
	Username string `json:"username"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func (h *authHandler) register(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
	var input registerRequest
	if err := c.ShouldBindJSON(&input); err != nil {
		writeError(c, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	input.Username = strings.TrimSpace(input.Username)
	input.Email = strings.TrimSpace(input.Email)
	if !usernamePattern.MatchString(input.Username) || len([]byte(input.Password)) < 8 || len([]byte(input.Password)) > 72 {
		writeError(c, http.StatusBadRequest, "invalid_request", "invalid username or password")
		return
	}
	if input.Email != "" {
		address, err := mail.ParseAddress(input.Email)
		if err != nil || address.Address != input.Email {
			writeError(c, http.StatusBadRequest, "invalid_request", "invalid email")
			return
		}
	}
	hash, err := auth.HashPassword(input.Password)
	if err != nil {
		writeError(c, http.StatusBadRequest, "invalid_request", "invalid password")
		return
	}
	user, err := h.users.CreateUser(c.Request.Context(), input.Username, input.Email, hash)
	if errors.Is(err, db.ErrUserConflict) {
		writeError(c, http.StatusConflict, "conflict", "username or email already exists")
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "internal", "could not create account")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"user": publicUser(user)})
}

func (h *authHandler) login(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
	var input loginRequest
	if err := c.ShouldBindJSON(&input); err != nil {
		writeError(c, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	input.Username = strings.TrimSpace(input.Username)
	if input.Username == "" || input.Password == "" {
		writeError(c, http.StatusBadRequest, "invalid_request", "username and password are required")
		return
	}
	user, err := h.users.UserByUsername(c.Request.Context(), input.Username)
	if errors.Is(err, sql.ErrNoRows) {
		auth.CheckPassword(dummyPasswordHash, input.Password)
		writeError(c, http.StatusUnauthorized, "invalid_credentials", "invalid username or password")
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "internal", "could not authenticate")
		return
	}
	if !auth.CheckPassword(user.PasswordHash, input.Password) {
		writeError(c, http.StatusUnauthorized, "invalid_credentials", "invalid username or password")
		return
	}
	token, err := auth.NewToken(user.ID, user.Username, h.secret)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "internal", "could not create session")
		return
	}
	if isWebSessionRequest(c) {
		setWebSession(c, token, 0)
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "user": publicUser(user)})
}

func (h *authHandler) me(c *gin.Context) {
	userID, ok := auth.UserID(c)
	if !ok {
		writeError(c, http.StatusUnauthorized, "unauthorized", "authentication required")
		return
	}
	user, err := h.users.UserByID(c.Request.Context(), userID)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(c, http.StatusUnauthorized, "unauthorized", "authentication required")
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "internal", "could not load account")
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": user.ID, "username": user.Username})
}

func publicUser(user db.User) gin.H {
	return gin.H{"id": user.ID, "username": user.Username}
}
