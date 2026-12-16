import {
  AppError,
  CatalogMangaDTO,
  DataSourceMode,
  Genre,
  Manga,
  MangaListResponse,
  MangaQueryParams,
} from '../types/models';
import { APIClient, apiClient } from './apiClient';
import { mapCatalogMangaDTO } from './mappers';
import { mockAdapter } from './mockAdapter';
import { MOCK_COVER_FALLBACKS } from './mockData';

type RawMangaListPayload =
  | {
      items?: CatalogMangaDTO[];
      data?: CatalogMangaDTO[];
      manga?: CatalogMangaDTO[];
      total?: number;
      limit?: number;
      offset?: number;
    }
  | CatalogMangaDTO[];

type RawGenrePayload = Genre[] | { genres?: Genre[] | string[]; data?: Genre[] | string[] };

export class CatalogService {
  private mode: DataSourceMode = 'mock';
  private client: APIClient;

  constructor(client: APIClient = apiClient, initialMode: DataSourceMode = 'mock') {
    this.client = client;
    this.mode = initialMode;
  }

  public getMode(): DataSourceMode {
    return this.mode;
  }

  public setMode(mode: DataSourceMode): void {
    this.mode = mode;
  }

  private assertEpoch(capturedEpoch: number, targetMode: DataSourceMode): void {
    if (!this.client.isEpochCurrent(capturedEpoch) || this.mode !== targetMode) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Catalog request was superseded by a session or adapter change.',
        retryable: false,
      });
    }
  }

  /**
   * GET /api/manga?q=...&genre=...&limit=20&offset=0
   * Requires a nonblank `q` parameter. Never dispatches empty-query or browse-all requests.
   */
  public async listManga(
    params: MangaQueryParams,
    explicitEpoch?: number
  ): Promise<MangaListResponse> {
    const trimmedQuery = (params.q || '').trim();
    if (!trimmedQuery) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        message: 'Enter a search term to query the manga catalog.',
      });
    }

    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    if (targetMode === 'mock') {
      const res = await mockAdapter.listManga(
        { ...params, q: trimmedQuery, limit, offset },
        capturedEpoch
      );
      this.assertEpoch(capturedEpoch, targetMode);
      return {
        items: res.items.map((dto) => mapCatalogMangaDTO(dto, MOCK_COVER_FALLBACKS[dto.id])),
        total: res.total,
        limit: res.limit,
        offset: res.offset,
      };
    }

    const searchParams = new URLSearchParams();
    searchParams.set('q', trimmedQuery);
    if (params.genre && params.genre.trim() && params.genre !== 'all') {
      searchParams.set('genre', params.genre.trim());
    }
    searchParams.set('limit', String(limit));
    searchParams.set('offset', String(offset));

    const payload = await this.client.request<RawMangaListPayload>(
      `/api/manga?${searchParams.toString()}`,
      { method: 'GET', sessionEpoch: capturedEpoch }
    );
    this.assertEpoch(capturedEpoch, targetMode);

    if (Array.isArray(payload)) {
      const mapped = payload.map((dto) => mapCatalogMangaDTO(dto));
      return { items: mapped, total: mapped.length, limit, offset };
    }

    const rawItems = payload.items || payload.data || payload.manga || [];
    const mapped = rawItems.map((dto) => mapCatalogMangaDTO(dto));
    return {
      items: mapped,
      total: payload.total ?? mapped.length,
      limit: payload.limit ?? limit,
      offset: payload.offset ?? offset,
    };
  }

  public async getMangaById(id: string, explicitEpoch?: number): Promise<Manga> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    if (targetMode === 'mock') {
      const dto = await mockAdapter.getMangaById(id, capturedEpoch);
      this.assertEpoch(capturedEpoch, targetMode);
      return mapCatalogMangaDTO(dto, MOCK_COVER_FALLBACKS[dto.id]);
    }

    const raw = await this.client.request<
      CatalogMangaDTO | { manga?: CatalogMangaDTO; data?: CatalogMangaDTO }
    >(`/api/manga/${encodeURIComponent(id)}`, {
      method: 'GET',
      sessionEpoch: capturedEpoch,
    });
    this.assertEpoch(capturedEpoch, targetMode);

    const dto =
      'id' in raw
        ? raw
        : raw.manga || raw.data || ({ id, title: id, author: 'Unknown Author' } as CatalogMangaDTO);
    return mapCatalogMangaDTO(dto);
  }

  public async listGenres(explicitEpoch?: number): Promise<Genre[]> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    if (targetMode === 'mock') {
      const genres = await mockAdapter.listGenres(capturedEpoch);
      this.assertEpoch(capturedEpoch, targetMode);
      return genres;
    }

    const payload = await this.client.request<RawGenrePayload>('/api/genres', {
      method: 'GET',
      sessionEpoch: capturedEpoch,
    });
    this.assertEpoch(capturedEpoch, targetMode);

    const rawList = Array.isArray(payload) ? payload : payload.genres || payload.data || [];
    return rawList.map((entry, idx) => {
      if (typeof entry === 'string') {
        return {
          id: `genre-${idx}`,
          name: entry,
          slug: entry.toLowerCase().replace(/\s+/g, '-'),
        };
      }
      return entry;
    });
  }
}

export const catalogService = new CatalogService(apiClient);
