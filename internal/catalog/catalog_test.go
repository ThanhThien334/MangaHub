package catalog

import (
	"context"
	"net"
	"path/filepath"
	"testing"
	"time"

	"github.com/ThanhThien334/MangaHub/proto/catalogpb"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/grpc/test/bufconn"
)

func TestCatalogMigrationSeedAndSearch(t *testing.T) {
	path := filepath.Join(t.TempDir(), "catalog.db")
	store, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	genres, err := store.ListGenres(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(genres) != 4 {
		t.Fatalf("genre count = %d, want 4: %v", len(genres), genres)
	}
	items, total, err := store.SearchManga(context.Background(), "Lanterns", "Fantasy", 20, 0)
	if err != nil {
		t.Fatal(err)
	}
	if total != 1 || len(items) != 1 || items[0].ID != "manga-001" {
		t.Fatalf("search results = %#v, total %d", items, total)
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	store, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	items, total, err = store.SearchManga(context.Background(), "", "", 50, 0)
	if err != nil {
		t.Fatal(err)
	}
	if total != 30 || len(items) != 30 {
		t.Fatalf("seed count after reopen = %d rows, total %d", len(items), total)
	}
}

func TestCatalogGRPCMethodsAndValidation(t *testing.T) {
	store, err := Open(filepath.Join(t.TempDir(), "catalog.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	client, cleanup := grpcTestClient(t, store)
	defer cleanup()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	manga, err := client.GetManga(ctx, &catalogpb.GetMangaRequest{Id: "manga-001"})
	if err != nil {
		t.Fatal(err)
	}
	if manga.GetTitle() != "Lanterns Beyond the Vale" || len(manga.GetGenres()) != 2 {
		t.Fatalf("manga = %#v", manga)
	}
	search, err := client.SearchManga(ctx, &catalogpb.SearchMangaRequest{Query: "Lanterns", Genre: "Fantasy", Limit: 20})
	if err != nil {
		t.Fatal(err)
	}
	if search.GetTotal() != 1 || len(search.GetMangas()) != 1 {
		t.Fatalf("search = %#v", search)
	}
	updated, err := client.UpdateChapters(ctx, &catalogpb.UpdateChaptersRequest{MangaId: "manga-001", TotalChapters: 43})
	if err != nil {
		t.Fatal(err)
	}
	if updated.GetMangaId() != "manga-001" || updated.GetTotalChapters() != 43 {
		t.Fatalf("update response = %#v", updated)
	}
	updatedManga, err := client.GetManga(ctx, &catalogpb.GetMangaRequest{Id: "manga-001"})
	if err != nil || updatedManga.GetTotalChapters() != 43 {
		t.Fatalf("updated manga = %#v, error = %v", updatedManga, err)
	}
	_, err = client.UpdateChapters(ctx, &catalogpb.UpdateChaptersRequest{MangaId: "manga-001", TotalChapters: 42})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("decreasing chapters code = %s, want %s", status.Code(err), codes.InvalidArgument)
	}
	_, err = client.GetManga(ctx, &catalogpb.GetMangaRequest{Id: "missing"})
	if status.Code(err) != codes.NotFound {
		t.Fatalf("missing manga code = %s, want %s", status.Code(err), codes.NotFound)
	}
	_, err = client.SearchManga(ctx, &catalogpb.SearchMangaRequest{Query: " "})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("empty query code = %s, want %s", status.Code(err), codes.InvalidArgument)
	}
	_, err = client.SearchManga(ctx, &catalogpb.SearchMangaRequest{Query: "Lanterns", Limit: 51})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("oversize limit code = %s, want %s", status.Code(err), codes.InvalidArgument)
	}
}

func grpcTestClient(t *testing.T, store *Store) (catalogpb.CatalogClient, func()) {
	t.Helper()
	listener := bufconn.Listen(1 << 20)
	server := NewGRPCServer(store)
	go server.Serve(listener)
	conn, err := grpc.NewClient("passthrough:///bufnet", grpc.WithContextDialer(func(context.Context, string) (net.Conn, error) {
		return listener.Dial()
	}), grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		server.Stop()
		listener.Close()
		t.Fatal(err)
	}
	cleanup := func() {
		conn.Close()
		server.Stop()
		listener.Close()
	}
	return catalogpb.NewCatalogClient(conn), cleanup
}
