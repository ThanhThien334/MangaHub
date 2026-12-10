package catalog

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

type Store struct {
	conn *sql.DB
}

type Manga struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Author        string   `json:"author"`
	Description   string   `json:"description"`
	Status        string   `json:"status"`
	TotalChapters int32    `json:"total_chapters"`
	CoverURL      string   `json:"cover_url"`
	Genres        []string `json:"genres"`
}

func Open(path string) (*Store, error) {
	dsn := path
	if strings.Contains(dsn, "?") {
		dsn += "&"
	} else {
		dsn += "?"
	}
	dsn += "_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_busy_timeout=5000"
	conn, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	conn.SetMaxOpenConns(8)
	conn.SetMaxIdleConns(8)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := conn.PingContext(ctx); err != nil {
		conn.Close()
		return nil, fmt.Errorf("ping catalog database: %w", err)
	}
	if err := migrate(ctx, conn); err != nil {
		conn.Close()
		return nil, err
	}
	if err := seed(ctx, conn); err != nil {
		conn.Close()
		return nil, err
	}
	return &Store{conn: conn}, nil
}

func (s *Store) Close() error {
	return s.conn.Close()
}

func migrate(ctx context.Context, conn *sql.DB) error {
	if _, err := conn.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (
		version TEXT PRIMARY KEY NOT NULL,
		applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`); err != nil {
		return fmt.Errorf("create catalog schema_migrations: %w", err)
	}
	var applied int
	err := conn.QueryRowContext(ctx, "SELECT 1 FROM schema_migrations WHERE version = ?", "0001_manga").Scan(&applied)
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("check catalog migration: %w", err)
	}
	migrationPath, err := projectFile("migrations", "catalog", "0001_manga.sql")
	if err != nil {
		return err
	}
	source, err := os.ReadFile(migrationPath)
	if err != nil {
		return fmt.Errorf("read catalog migration: %w", err)
	}
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin catalog migration: %w", err)
	}
	if _, err := tx.ExecContext(ctx, string(source)); err != nil {
		tx.Rollback()
		return fmt.Errorf("apply catalog migration: %w", err)
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO schema_migrations(version) VALUES (?)", "0001_manga"); err != nil {
		tx.Rollback()
		return fmt.Errorf("record catalog migration: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit catalog migration: %w", err)
	}
	return nil
}

func projectFile(parts ...string) (string, error) {
	relative := filepath.Join(parts...)
	if _, err := os.Stat(relative); err == nil {
		return filepath.Abs(relative)
	}
	_, source, _, ok := runtime.Caller(0)
	if !ok {
		return "", fmt.Errorf("locate catalog source directory")
	}
	base := append([]string{filepath.Dir(source), "..", ".."}, parts...)
	return filepath.Abs(filepath.Join(base...))
}
