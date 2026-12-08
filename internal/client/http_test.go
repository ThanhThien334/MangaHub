package client

import (
	"context"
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
