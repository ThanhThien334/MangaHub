package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"modernc.org/sqlite"
)

var ErrUserConflict = errors.New("user conflict")

type User struct {
	ID           string
	Username     string
	Email        string
	PasswordHash string
	CreatedAt    string
}

const userColumns = `id, username, COALESCE(email, ''), password_hash, created_at`

func (s *Store) CreateUser(ctx context.Context, username, email, passwordHash string) (User, error) {
	var emailValue any
	if email != "" {
		emailValue = email
	}
	id := uuid.NewString()
	_, err := s.conn.ExecContext(ctx,
		`INSERT INTO users(id, username, email, password_hash) VALUES (?, ?, ?, ?)`,
		id, username, emailValue, passwordHash,
	)
	if err != nil {
		var sqliteErr *sqlite.Error
		if errors.As(err, &sqliteErr) && sqliteErr.Code()&0xff == 19 {
			return User{}, fmt.Errorf("%w: %v", ErrUserConflict, err)
		}
		return User{}, err
	}
	return s.UserByID(ctx, id)
}

func (s *Store) UserByUsername(ctx context.Context, username string) (User, error) {
	return scanUser(s.conn.QueryRowContext(ctx,
		`SELECT `+userColumns+` FROM users WHERE username = ? COLLATE NOCASE`, username,
	))
}

func (s *Store) UserByID(ctx context.Context, id string) (User, error) {
	return scanUser(s.conn.QueryRowContext(ctx,
		`SELECT `+userColumns+` FROM users WHERE id = ?`, id,
	))
}

func scanUser(row *sql.Row) (User, error) {
	var user User
	err := row.Scan(&user.ID, &user.Username, &user.Email, &user.PasswordHash, &user.CreatedAt)
	return user, err
}
