package client

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthOK(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/health" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok","service":"api"}`))
	}))
	defer srv.Close()

	if err := NewAPIClient(srv.URL).Health(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestHealthBadStatus(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()

	if err := NewAPIClient(srv.URL).Health(context.Background()); err == nil {
		t.Fatal("expected error for status 500")
	}
}

func TestHealthOffline(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	url := srv.URL
	srv.Close()

	if err := NewAPIClient(url).Health(context.Background()); err == nil {
		t.Fatal("expected error when server is down")
	}
}

func TestBaseURLTrailingSlash(t *testing.T) {
	if got := NewAPIClient("http://localhost:8080/").BaseURL; got != "http://localhost:8080" {
		t.Fatalf("BaseURL = %q", got)
	}
}

func TestRegister(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/auth/register" {
			t.Fatalf("request = %s %s", r.Method, r.URL.Path)
		}
		var body map[string]string
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body["username"] != "reader" || body["email"] != "reader@example.test" || body["password"] != "password123" {
			t.Fatalf("request body = %#v", body)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"user":{"id":"u-1","username":"reader"}}`))
	}))
	defer srv.Close()

	user, err := NewAPIClient(srv.URL).Register(context.Background(), "reader", "reader@example.test", "password123")
	if err != nil {
		t.Fatal(err)
	}
	if user.ID != "u-1" || user.Username != "reader" {
		t.Fatalf("user = %#v", user)
	}
}

func TestLoginStoresToken(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/auth/login":
			if r.Method != http.MethodPost {
				t.Fatalf("login method = %s", r.Method)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"token-value","user":{"id":"u-1","username":"reader"}}`))
		case "/api/me":
			if got := r.Header.Get("Authorization"); got != "Bearer token-value" {
				t.Fatalf("Authorization = %q", got)
			}
			_, _ = w.Write([]byte(`{"id":"u-1","username":"reader"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	api := NewAPIClient(srv.URL)
	result, err := api.Login(context.Background(), "reader", "password123")
	if err != nil {
		t.Fatal(err)
	}
	if result.Token != "token-value" {
		t.Fatalf("login token = %q", result.Token)
	}
	user, err := api.Me(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if user.Username != "reader" {
		t.Fatalf("user = %#v", user)
	}
}

func TestMeSendsBearerToken(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/api/me" {
			t.Fatalf("request = %s %s", r.Method, r.URL.Path)
		}
		if got := r.Header.Get("Authorization"); got != "Bearer token-value" {
			t.Fatalf("Authorization = %q", got)
		}
		_, _ = w.Write([]byte(`{"id":"u-1","username":"reader"}`))
	}))
	defer srv.Close()

	api := NewAPIClient(srv.URL)
	api.SetToken("token-value")
	user, err := api.Me(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if user.ID != "u-1" || user.Username != "reader" {
		t.Fatalf("user = %#v", user)
	}
}

func TestAPIErrorDecoded(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"code":"invalid_credentials","message":"invalid username or password"}}`))
	}))
	defer srv.Close()

	_, err := NewAPIClient(srv.URL).Login(context.Background(), "reader", "wrongpass")
	var apiErr *APIError
	if !errors.As(err, &apiErr) {
		t.Fatalf("error type = %T, want *APIError", err)
	}
	if apiErr.Code != "invalid_credentials" || apiErr.Message != "invalid username or password" || apiErr.StatusCode != http.StatusUnauthorized {
		t.Fatalf("API error = %#v", apiErr)
	}
}
