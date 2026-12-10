package main

import (
	"context"
	"net"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/catalog"
	"github.com/ThanhThien334/MangaHub/internal/config"
	"github.com/ThanhThien334/MangaHub/internal/logging"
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
	logger := logging.New("catalog", cfg.LogLevel)
	store, err := catalog.Open(cfg.CatalogDBPath)
	if err != nil {
		logger.Error("catalog database open failed", "error", err)
		return err
	}
	defer store.Close()
	listener, err := net.Listen("tcp", cfg.GRPCAddr)
	if err != nil {
		logger.Error("catalog listener failed", "addr", cfg.GRPCAddr, "error", err)
		return err
	}
	server := catalog.NewReflectedGRPCServer(store)
	serveErr := make(chan error, 1)
	go func() {
		serveErr <- server.Serve(listener)
	}()
	logger.Info("catalog listening", "addr", listener.Addr().String())

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	select {
	case err := <-serveErr:
		if err != nil {
			logger.Error("catalog server stopped", "error", err)
			return err
		}
		return nil
	case <-ctx.Done():
		stopped := make(chan struct{})
		go func() {
			server.GracefulStop()
			close(stopped)
		}()
		select {
		case <-stopped:
		case <-time.After(5 * time.Second):
			server.Stop()
			<-stopped
		}
		listener.Close()
		logger.Info("catalog stopped")
		return nil
	}
}
