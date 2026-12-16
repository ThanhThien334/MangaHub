package catalog

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"github.com/ThanhThien334/MangaHub/proto/catalogpb"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/reflection"
	"google.golang.org/grpc/status"
)

type rpcServer struct {
	catalogpb.UnimplementedCatalogServer
	store    *Store
	mangaDex *mangaDexSource
}

func NewGRPCServer(store *Store) *grpc.Server {
	server := grpc.NewServer()
	catalogpb.RegisterCatalogServer(server, &rpcServer{store: store})
	return server
}

func NewReflectedGRPCServer(store *Store) *grpc.Server {
	server := grpc.NewServer()
	catalogpb.RegisterCatalogServer(server, &rpcServer{store: store, mangaDex: newMangaDexSource()})
	reflection.Register(server)
	return server
}

func (s *rpcServer) GetManga(ctx context.Context, request *catalogpb.GetMangaRequest) (*catalogpb.Manga, error) {
	if request == nil || strings.TrimSpace(request.GetId()) == "" {
		return nil, status.Error(codes.InvalidArgument, "manga id is required")
	}
	manga, err := s.store.GetManga(ctx, strings.TrimSpace(request.GetId()))
	if err == sql.ErrNoRows {
		return nil, status.Error(codes.NotFound, "manga not found")
	}
	if err != nil {
		return nil, status.Error(codes.Internal, "could not load manga")
	}
	return toProto(manga), nil
}

func (s *rpcServer) SearchManga(ctx context.Context, request *catalogpb.SearchMangaRequest) (*catalogpb.SearchMangaResponse, error) {
	if request == nil || strings.TrimSpace(request.GetQuery()) == "" {
		return nil, status.Error(codes.InvalidArgument, "query is required")
	}
	limit := request.GetLimit()
	if limit == 0 {
		limit = 20
	}
	if limit < 0 || limit > 50 || request.GetOffset() < 0 {
		return nil, status.Error(codes.InvalidArgument, "limit must be between 1 and 50 and offset must be non-negative")
	}
	manga, total, err := s.store.SearchManga(ctx, strings.TrimSpace(request.GetQuery()), strings.TrimSpace(request.GetGenre()), limit, request.GetOffset())
	if err != nil {
		return nil, status.Error(codes.Internal, "could not search manga")
	}
	if total == 0 && request.GetOffset() == 0 && strings.TrimSpace(request.GetGenre()) == "" && s.mangaDex != nil {
		manga, err = s.mangaDex.lookup(ctx, strings.TrimSpace(request.GetQuery()), limit)
		if err != nil {
			return nil, status.Error(codes.Unavailable, "external manga metadata is temporarily unavailable")
		}
		if err := s.store.saveMangaDexResults(ctx, manga); err != nil {
			return nil, status.Error(codes.Internal, "could not save external manga metadata")
		}
		total = int32(len(manga))
	}
	response := &catalogpb.SearchMangaResponse{Total: total, Mangas: make([]*catalogpb.Manga, 0, len(manga))}
	for _, item := range manga {
		response.Mangas = append(response.Mangas, toProto(item))
	}
	return response, nil
}

func (s *rpcServer) UpdateChapters(ctx context.Context, request *catalogpb.UpdateChaptersRequest) (*catalogpb.UpdateChaptersResponse, error) {
	if request == nil || strings.TrimSpace(request.GetMangaId()) == "" || request.GetTotalChapters() < 1 {
		return nil, status.Error(codes.InvalidArgument, "manga id and positive total chapters are required")
	}
	mangaID := strings.TrimSpace(request.GetMangaId())
	total, err := s.store.UpdateChapters(ctx, mangaID, request.GetTotalChapters())
	if err == sql.ErrNoRows {
		return nil, status.Error(codes.NotFound, "manga not found")
	}
	if errors.Is(err, ErrChapterCountMustIncrease) {
		return nil, status.Error(codes.InvalidArgument, "total chapters must increase")
	}
	if err != nil {
		return nil, status.Error(codes.Internal, "could not update manga chapters")
	}
	return &catalogpb.UpdateChaptersResponse{MangaId: mangaID, TotalChapters: total}, nil
}

func toProto(manga Manga) *catalogpb.Manga {
	return &catalogpb.Manga{
		Id:            manga.ID,
		Title:         manga.Title,
		Author:        manga.Author,
		Description:   manga.Description,
		Status:        manga.Status,
		TotalChapters: manga.TotalChapters,
		CoverUrl:      manga.CoverURL,
		Genres:        manga.Genres,
	}
}
