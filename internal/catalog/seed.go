package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
)

var ErrChapterCountMustIncrease = errors.New("total chapters must increase")

func seed(ctx context.Context, conn *sql.DB) error {
	seedPath, err := projectFile("seed", "manga.json")
	if err != nil {
		return err
	}
	source, err := os.ReadFile(seedPath)
	if err != nil {
		return fmt.Errorf("read manga seed: %w", err)
	}
	var entries []Manga
	if err := json.Unmarshal(source, &entries); err != nil {
		return fmt.Errorf("decode manga seed: %w", err)
	}
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin manga seed: %w", err)
	}
	for _, manga := range entries {
		if manga.ID == "" || manga.Title == "" {
			tx.Rollback()
			return fmt.Errorf("manga seed contains an empty id or title")
		}
		_, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO manga(id, title, author, description, status, total_chapters, cover_url)
			VALUES (?, ?, ?, ?, ?, ?, ?)`, manga.ID, manga.Title, manga.Author, manga.Description, manga.Status, manga.TotalChapters, manga.CoverURL)
		if err != nil {
			tx.Rollback()
			return fmt.Errorf("seed manga %s: %w", manga.ID, err)
		}
		for _, genre := range manga.Genres {
			if _, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO manga_genres(manga_id, genre) VALUES (?, ?)", manga.ID, genre); err != nil {
				tx.Rollback()
				return fmt.Errorf("seed genre for %s: %w", manga.ID, err)
			}
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit manga seed: %w", err)
	}
	return nil
}

func (s *Store) GetManga(ctx context.Context, id string) (Manga, error) {
	var manga Manga
	err := s.conn.QueryRowContext(ctx, `SELECT id, title, COALESCE(author, ''), COALESCE(description, ''),
		COALESCE(status, ''), COALESCE(total_chapters, 0), COALESCE(cover_url, '') FROM manga WHERE id = ?`, id).
		Scan(&manga.ID, &manga.Title, &manga.Author, &manga.Description, &manga.Status, &manga.TotalChapters, &manga.CoverURL)
	if err != nil {
		return Manga{}, err
	}
	manga.Genres, err = s.genres(ctx, id)
	return manga, err
}

func (s *Store) SearchManga(ctx context.Context, query, genre string, limit, offset int32) ([]Manga, int32, error) {
	searchTerm := "%" + escapeLike(query) + "%"
	var total int32
	err := s.conn.QueryRowContext(ctx, `SELECT COUNT(*) FROM manga m
		WHERE m.title LIKE ? ESCAPE '\' COLLATE NOCASE
		AND (? = '' OR EXISTS (SELECT 1 FROM manga_genres g WHERE g.manga_id = m.id AND g.genre = ? COLLATE NOCASE))`,
		searchTerm, genre, genre).Scan(&total)
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.conn.QueryContext(ctx, `SELECT m.id, m.title, COALESCE(m.author, ''), COALESCE(m.description, ''),
		COALESCE(m.status, ''), COALESCE(m.total_chapters, 0), COALESCE(m.cover_url, '')
		FROM manga m WHERE m.title LIKE ? ESCAPE '\' COLLATE NOCASE
		AND (? = '' OR EXISTS (SELECT 1 FROM manga_genres g WHERE g.manga_id = m.id AND g.genre = ? COLLATE NOCASE))
		ORDER BY m.title COLLATE NOCASE LIMIT ? OFFSET ?`, searchTerm, genre, genre, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	results := make([]Manga, 0)
	for rows.Next() {
		var manga Manga
		if err := rows.Scan(&manga.ID, &manga.Title, &manga.Author, &manga.Description, &manga.Status, &manga.TotalChapters, &manga.CoverURL); err != nil {
			return nil, 0, err
		}
		manga.Genres, err = s.genres(ctx, manga.ID)
		if err != nil {
			return nil, 0, err
		}
		results = append(results, manga)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return results, total, nil
}

func (s *Store) ListGenres(ctx context.Context) ([]string, error) {
	rows, err := s.conn.QueryContext(ctx, "SELECT DISTINCT genre FROM manga_genres ORDER BY genre COLLATE NOCASE")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	genres := make([]string, 0)
	for rows.Next() {
		var genre string
		if err := rows.Scan(&genre); err != nil {
			return nil, err
		}
		genres = append(genres, genre)
	}
	return genres, rows.Err()
}

func (s *Store) UpdateChapters(ctx context.Context, mangaID string, totalChapters int32) (int32, error) {
	result, err := s.conn.ExecContext(ctx, `UPDATE manga SET total_chapters = ?
		WHERE id = ? AND COALESCE(total_chapters, 0) < ?`, totalChapters, mangaID, totalChapters)
	if err != nil {
		return 0, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return 0, err
	}
	if affected == 1 {
		return totalChapters, nil
	}
	var current int32
	err = s.conn.QueryRowContext(ctx, "SELECT COALESCE(total_chapters, 0) FROM manga WHERE id = ?", mangaID).Scan(&current)
	if err != nil {
		return 0, err
	}
	return current, ErrChapterCountMustIncrease
}

func (s *Store) genres(ctx context.Context, mangaID string) ([]string, error) {
	rows, err := s.conn.QueryContext(ctx, "SELECT genre FROM manga_genres WHERE manga_id = ? ORDER BY genre COLLATE NOCASE", mangaID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	genres := make([]string, 0)
	for rows.Next() {
		var genre string
		if err := rows.Scan(&genre); err != nil {
			return nil, err
		}
		genres = append(genres, genre)
	}
	return genres, rows.Err()
}

func escapeLike(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	value = strings.ReplaceAll(value, `%`, `\%`)
	return strings.ReplaceAll(value, `_`, `\_`)
}
