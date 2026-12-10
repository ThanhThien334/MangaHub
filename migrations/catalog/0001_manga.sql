CREATE TABLE manga (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT,
    description TEXT,
    status TEXT,
    total_chapters INTEGER,
    cover_url TEXT
);

CREATE TABLE manga_genres (
    manga_id TEXT NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
    genre TEXT NOT NULL,
    PRIMARY KEY (manga_id, genre)
);

CREATE INDEX idx_manga_title ON manga(title COLLATE NOCASE);
CREATE INDEX idx_genre ON manga_genres(genre);
