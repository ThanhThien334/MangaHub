package main

import (
	"log"
	"os"

	"github.com/ThanhThien334/MangaHub/internal/client"
	"github.com/ThanhThien334/MangaHub/internal/tui"
)

func main() {
	baseURL := os.Getenv("API_URL")
	if baseURL == "" {
		baseURL = "http://127.0.0.1:8080"
	}

	app := tui.New(client.NewAPIClient(baseURL))
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
