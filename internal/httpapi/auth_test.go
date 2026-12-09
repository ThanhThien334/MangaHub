package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/ThanhThien334/MangaHub/internal/db"
	"github.com/gin-gonic/gin"
)

const testJWTSecret = "test-secret-for-auth-tests"

func newAuthTestRouter(t *testing.T) *gin.Engine {
	t.Helper()
	store, err := db.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	return NewRouter(store, testJWTSecret)
}

func performJSON(router http.Handler, method, path string, body any, token string) *httptest.ResponseRecorder {
	data, _ := json.Marshal(body)
	request := httptest.NewRequest(method, path, bytes.NewReader(data))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func registerTestUser(t *testing.T, router http.Handler, username string) *httptest.ResponseRecorder {
	t.Helper()
	return performJSON(router, http.MethodPost, "/api/auth/register", map[string]string{
		"username": username,
		"email":    "",
		"password": "correct-horse-9",
	}, "")
}

func loginTestUser(t *testing.T, router http.Handler, username, password string) string {
	t.Helper()
	response := performJSON(router, http.MethodPost, "/api/auth/login", map[string]string{
		"username": username,
		"password": password,
	}, "")
	if response.Code != http.StatusOK {
		t.Fatalf("login status = %d, body = %s", response.Code, response.Body.String())
	}
	var body struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	return body.Token
}

func TestRegisterLoginAndMe(t *testing.T) {
	router := newAuthTestRouter(t)
	registered := registerTestUser(t, router, "alice")
	if registered.Code != http.StatusCreated {
		t.Fatalf("register status = %d, body = %s", registered.Code, registered.Body.String())
	}
	if bytes.Contains(registered.Body.Bytes(), []byte("password_hash")) {
		t.Fatal("register response contains password hash")
	}

	token := loginTestUser(t, router, "alice", "correct-horse-9")
	me := httptest.NewRecorder()
	router.ServeHTTP(me, httptest.NewRequest(http.MethodGet, "/api/me", nil))
	if me.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated /api/me status = %d, want %d", me.Code, http.StatusUnauthorized)
	}

	authorized := performJSON(router, http.MethodGet, "/api/me", nil, token)
	if authorized.Code != http.StatusOK {
		t.Fatalf("authenticated /api/me status = %d, body = %s", authorized.Code, authorized.Body.String())
	}
	if bytes.Contains(authorized.Body.Bytes(), []byte("password_hash")) {
		t.Fatal("/api/me response contains password hash")
	}
}

func TestRegisterConflictIsCaseInsensitive(t *testing.T) {
	router := newAuthTestRouter(t)
	if response := registerTestUser(t, router, "Alice"); response.Code != http.StatusCreated {
		t.Fatalf("first register status = %d", response.Code)
	}
	if response := registerTestUser(t, router, "alice"); response.Code != http.StatusConflict {
		t.Fatalf("duplicate register status = %d, want %d", response.Code, http.StatusConflict)
	}
}

func TestLoginFailuresUseSameResponse(t *testing.T) {
	router := newAuthTestRouter(t)
	if response := registerTestUser(t, router, "alice"); response.Code != http.StatusCreated {
		t.Fatalf("register status = %d", response.Code)
	}
	wrongPassword := performJSON(router, http.MethodPost, "/api/auth/login", map[string]string{
		"username": "alice",
		"password": "incorrect-password",
	}, "")
	missingUser := performJSON(router, http.MethodPost, "/api/auth/login", map[string]string{
		"username": "missing",
		"password": "incorrect-password",
	}, "")
	if wrongPassword.Code != http.StatusUnauthorized || missingUser.Code != http.StatusUnauthorized {
		t.Fatalf("unexpected login statuses: wrong password %d, missing user %d", wrongPassword.Code, missingUser.Code)
	}
	if wrongPassword.Body.String() != missingUser.Body.String() {
		t.Fatalf("login failure responses differ: %s / %s", wrongPassword.Body.String(), missingUser.Body.String())
	}
}

func TestMeRejectsTamperedToken(t *testing.T) {
	router := newAuthTestRouter(t)
	if response := registerTestUser(t, router, "alice"); response.Code != http.StatusCreated {
		t.Fatalf("register status = %d", response.Code)
	}
	token := loginTestUser(t, router, "alice", "correct-horse-9")
	parts := bytes.Split([]byte(token), []byte("."))
	if parts[2][0] == 'A' {
		parts[2][0] = 'B'
	} else {
		parts[2][0] = 'A'
	}
	tampered := string(bytes.Join(parts, []byte(".")))
	response := performJSON(router, http.MethodGet, "/api/me", nil, tampered)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("tampered token status = %d, want %d", response.Code, http.StatusUnauthorized)
	}
}
