package main

import (
	"context"
	"errors"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/config"
	"github.com/ThanhThien334/MangaHub/internal/db"
	"github.com/ThanhThien334/MangaHub/internal/httpapi"
	"github.com/ThanhThien334/MangaHub/internal/logging"
	"github.com/ThanhThien334/MangaHub/proto/catalogpb"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

func main() {
	if err := run(); err != nil {
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	logger := logging.New("api", cfg.LogLevel)
	if cfg.UsingDefaultSecret() {
		logger.Warn("using default JWT secret")
	}
	store, err := db.Open(cfg.DBPath)
	if err != nil {
		logger.Error("database open failed", "error", err)
		return err
	}
	defer store.Close()
	conn, err := grpc.NewClient(grpcTarget(cfg.GRPCAddr), grpc.WithTransportCredentials(insecure.NewCredentials()))
	var catalogClient catalogpb.CatalogClient
	if err != nil {
		logger.Warn("catalog client unavailable", "addr", cfg.GRPCAddr, "error", err)
	} else {
		defer conn.Close()
		catalogClient = catalogpb.NewCatalogClient(conn)
	}

	server := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           httpapi.NewRouterWithCatalog(store, cfg.JWTSecret, catalogClient),
		ReadHeaderTimeout: 5 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	serverErr := make(chan error, 1)
	go func() {
		serverErr <- server.ListenAndServe()
	}()

	select {
	case err := <-serverErr:
		if !errors.Is(err, http.ErrServerClosed) {
			logger.Error("api server stopped", "error", err)
			return err
		}
		return nil
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Error("api shutdown failed", "error", err)
			return err
		}
		if err := <-serverErr; err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("api server stopped", "error", err)
			return err
		}
		logger.Info("api server stopped")
		return nil
	}
}

func grpcTarget(addr string) string {
	if strings.Contains(addr, "://") {
		return addr
	}
	if strings.HasPrefix(addr, ":") {
		addr = "127.0.0.1" + addr
	} else if strings.HasPrefix(addr, "0.0.0.0:") {
		addr = "127.0.0.1" + strings.TrimPrefix(addr, "0.0.0.0")
	} else if host, port, err := net.SplitHostPort(addr); err == nil && host == "" {
		addr = net.JoinHostPort("127.0.0.1", port)
	}
	return "passthrough:///" + addr
}
