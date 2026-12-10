.PHONY: build run-api run-catalog run-tui test fmt vet proto

build:
	go build -o bin/ ./cmd/...

run-api:
	go run ./cmd/api

run-catalog:
	go run ./cmd/catalog

run-tui:
	go run ./cmd/tui

test:
	go test ./...

fmt:
	gofmt -w .

vet:
	go vet ./...

proto:
	protoc --go_out=. --go_opt=module=github.com/ThanhThien334/MangaHub --go-grpc_out=. --go-grpc_opt=module=github.com/ThanhThien334/MangaHub proto/catalog.proto
