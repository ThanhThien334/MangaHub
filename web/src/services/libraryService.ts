import {
  AddLibraryRequest,
  AppError,
  DataSourceMode,
  LibraryEntry,
  LibraryItemDTO,
  PartialLibraryUpdateDTO,
  UpdateLibraryRequest,
  UpdateProgressRequest,
} from '../types/models';
import { APIClient, apiClient } from './apiClient';
import { mapLibraryItemDTO, mergePartialLibraryEntry } from './mappers';
import { mockAdapter } from './mockAdapter';
import { MOCK_COVER_FALLBACKS, MOCK_MANGA_CATALOG_DTOS } from './mockData';

function libraryEntryPath(mangaId: string, entryId?: string): string {
  const path = `/api/library/${encodeURIComponent(mangaId)}`;
  return entryId ? `${path}?expected_entry_id=${encodeURIComponent(entryId)}` : path;
}

type RawLibraryPayload =
  | LibraryItemDTO[]
  | { items?: LibraryItemDTO[]; library?: LibraryItemDTO[]; data?: LibraryItemDTO[] };

export class LibraryService {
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
        message: 'Library operation was superseded by a session or adapter change.',
        retryable: false,
      });
    }
  }

  private getMockVisualEnrichment(mangaId: string, mode: DataSourceMode) {
    if (mode !== 'mock') return undefined;
    const dto = MOCK_MANGA_CATALOG_DTOS.find((m) => m.id === mangaId);
    return {
      cover_url: dto?.cover_url,
      cover_fallback: MOCK_COVER_FALLBACKS[mangaId],
      author: dto?.author,
      title: dto?.title,
      total_chapters: dto?.total_chapters,
    };
  }

  public async getLibrary(explicitEpoch?: number): Promise<LibraryEntry[]> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    if (targetMode === 'mock') {
      const dtos = await mockAdapter.getLibrary(capturedEpoch);
      this.assertEpoch(capturedEpoch, targetMode);
      return dtos.map((dto) =>
        mapLibraryItemDTO(dto, this.getMockVisualEnrichment(dto.manga_id, targetMode))
      );
    }

    const payload = await this.client.request<RawLibraryPayload>('/api/library', {
      method: 'GET',
      requiresAuth: true,
      sessionEpoch: capturedEpoch,
    });
    this.assertEpoch(capturedEpoch, targetMode);

    const dtos = Array.isArray(payload)
      ? payload
      : payload.items || payload.library || payload.data || [];

    return dtos.map((dto) => mapLibraryItemDTO(dto));
  }

  public async addToLibrary(
    req: AddLibraryRequest,
    metadataHint?: {
      title?: string;
      total_chapters?: number;
      cover_url?: string;
      author?: string;
    },
    explicitEpoch?: number
  ): Promise<LibraryEntry> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    const body: AddLibraryRequest = {
      manga_id: req.manga_id,
      status: req.status,
      ...(typeof req.chapter === 'number' ? { chapter: req.chapter } : {}),
    };

    if (targetMode === 'mock') {
      const dto = await mockAdapter.addToLibrary(body, capturedEpoch);
      this.assertEpoch(capturedEpoch, targetMode);
      return mapLibraryItemDTO(dto, {
        ...this.getMockVisualEnrichment(dto.manga_id, targetMode),
        ...metadataHint,
      });
    }

    const dto = await this.client.request<LibraryItemDTO>('/api/library', {
      method: 'POST',
      body,
      requiresAuth: true,
      sessionEpoch: capturedEpoch,
    });
    this.assertEpoch(capturedEpoch, targetMode);

    return mapLibraryItemDTO(dto, metadataHint);
  }

  /**
   * PATCH /api/library/:manga_id
   * Backend returns a partial record; preserve existing metadata via mergePartialLibraryEntry.
   */
  public async updateEntry(
    mangaId: string,
    req: UpdateLibraryRequest,
    existing?: LibraryEntry,
    explicitEpoch?: number
  ): Promise<LibraryEntry> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    const partial =
      targetMode === 'mock'
        ? await mockAdapter.updateLibraryEntry(mangaId, req, capturedEpoch)
        : await this.client.request<PartialLibraryUpdateDTO>(
            libraryEntryPath(mangaId, existing?.entry_id),
            {
              method: 'PATCH',
              body: { status: req.status },
              requiresAuth: true,
              sessionEpoch: capturedEpoch,
            }
          );

    this.assertEpoch(capturedEpoch, targetMode);
    return mergePartialLibraryEntry(existing, partial, mangaId);
  }

  public async removeEntry(mangaId: string, explicitEpoch?: number, entryId?: string): Promise<void> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    if (targetMode === 'mock') {
      await mockAdapter.deleteLibraryEntry(mangaId, capturedEpoch);
      this.assertEpoch(capturedEpoch, targetMode);
      return;
    }

    await this.client.request<void>(libraryEntryPath(mangaId, entryId), {
      method: 'DELETE',
      requiresAuth: true,
      sessionEpoch: capturedEpoch,
    });
    this.assertEpoch(capturedEpoch, targetMode);
  }

  /**
   * PUT /api/library/:manga_id/progress
   * Payload uses `chapter` (not `current_chapter`) and `expected_version`.
   * Includes `expected_entry_id` only when provided (prepared for MH-004B).
   * Preserves existing metadata when merging the backend's partial record response.
   */
  public async updateProgress(
    mangaId: string,
    req: UpdateProgressRequest,
    existing?: LibraryEntry,
    explicitEpoch?: number
  ): Promise<LibraryEntry> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    const body: UpdateProgressRequest = {
      chapter: req.chapter,
      expected_version: req.expected_version,
      expected_entry_id: req.expected_entry_id ?? existing?.entry_id,
    };

    const partial =
      targetMode === 'mock'
        ? await mockAdapter.updateProgress(mangaId, body, capturedEpoch)
        : await this.client.request<PartialLibraryUpdateDTO>(
            `/api/library/${encodeURIComponent(mangaId)}/progress`,
            {
              method: 'PUT',
              body,
              requiresAuth: true,
              sessionEpoch: capturedEpoch,
            }
          );

    this.assertEpoch(capturedEpoch, targetMode);
    return mergePartialLibraryEntry(existing, partial, mangaId);
  }

  /**
   * Mock-only helper allowing reviewers to simulate an out-of-band update
   * from another session so the 409 Version Conflict flow can be inspected.
   */
  public async simulateRemoteVersionBump(mangaId: string): Promise<LibraryEntry | null> {
    if (this.mode !== 'mock') return null;
    const dto = await mockAdapter.bumpVersionRemotely(mangaId);
    if (!dto) return null;
    return mapLibraryItemDTO(dto, this.getMockVisualEnrichment(dto.manga_id, 'mock'));
  }
}

export const libraryService = new LibraryService(apiClient);
