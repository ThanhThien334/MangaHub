package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

var mangaDexID = regexp.MustCompile(`^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$`)

type mangaDexSource struct {
	client *http.Client
	slots  chan struct{}
}

func newMangaDexSource() *mangaDexSource {
	return &mangaDexSource{
		client: &http.Client{
			Timeout:       1800 * time.Millisecond,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		slots: make(chan struct{}, 2),
	}
}

func (s *mangaDexSource) lookup(ctx context.Context, query string, limit int32) ([]Manga, error) {
	if utf8.RuneCountInString(query) > 120 {
		return nil, nil
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		return nil, fmt.Errorf("MangaDex lookup busy")
	}
	params := url.Values{
		"title": {query}, "limit": {fmt.Sprint(min(limit, 10))},
		"contentRating[]": {"safe"}, "includes[]": {"author"}, "order[relevance]": {"desc"},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.mangadex.org/manga?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "MangaHub-StudentProject/1.0")
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("MangaDex HTTP %d", resp.StatusCode)
	}
	var payload struct {
		Result string
		Data   []struct {
			ID         string
			Attributes struct {
				Title       map[string]string
				Description map[string]string
				Status      string
				Tags        []struct {
					Attributes struct {
						Group string
						Name  map[string]string
					}
				}
			}
			Relationships []struct {
				Type       string
				Attributes struct{ Name string }
			}
		}
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&payload); err != nil {
		return nil, err
	}
	if payload.Result != "ok" {
		return nil, fmt.Errorf("unexpected MangaDex response")
	}
	items := make([]Manga, 0, len(payload.Data))
	for _, record := range payload.Data {
		title := preferredText(record.Attributes.Title)
		if !mangaDexID.MatchString(record.ID) || title == "" {
			continue
		}
		item := Manga{
			ID: "mangadex:" + record.ID, Title: title, Status: record.Attributes.Status,
			Description: preferredText(record.Attributes.Description),
		}
		var authors []string
		for _, relation := range record.Relationships {
			if relation.Type == "author" && relation.Attributes.Name != "" {
				authors = append(authors, relation.Attributes.Name)
			}
		}
		item.Author = strings.Join(authors, ", ")
		for _, tag := range record.Attributes.Tags {
			if name := preferredText(tag.Attributes.Name); tag.Attributes.Group == "genre" && name != "" {
				item.Genres = append(item.Genres, name)
			}
		}
		items = append(items, item)
	}
	return items, nil
}

func preferredText(values map[string]string) string {
	if value := strings.TrimSpace(values["en"]); value != "" {
		return value
	}
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		if value := strings.TrimSpace(values[key]); value != "" {
			return value
		}
	}
	return ""
}

func (s *Store) saveMangaDexResults(ctx context.Context, items []Manga) error {
	if len(items) == 0 {
		return nil
	}
	tx, err := s.conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, item := range items {
		if _, err := tx.ExecContext(ctx, `INSERT INTO manga (id, title, author, description, status, total_chapters)
			VALUES (?, ?, ?, ?, ?, 0) ON CONFLICT (id) DO NOTHING`,
			item.ID, item.Title, item.Author, item.Description, item.Status); err != nil {
			return err
		}
		for _, genre := range item.Genres {
			if _, err := tx.ExecContext(ctx, `INSERT INTO manga_genres (manga_id, genre)
				VALUES (?, ?) ON CONFLICT DO NOTHING`, item.ID, genre); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}
