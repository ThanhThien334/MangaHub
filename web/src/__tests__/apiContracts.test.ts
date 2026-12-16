import { describe, expect, it, vi } from 'vitest';
import { APIClient } from '../services/apiClient';
import { AuthService } from '../services/authService';
import { CatalogService } from '../services/catalogService';
import { LibraryService } from '../services/libraryService';
import {
  mapCatalogMangaDTO,
  mapLibraryItemDTO,
  mergePartialLibraryEntry,
} from '../services/mappers';
import { AppError } from '../types/models';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('REST API Contract Alignment (Fixture-Based)', () => {
  it('sends username and password for POST /api/auth/login', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        token: 'jwt-live-token-123',
        user: { id: 'u-1', username: 'alice', email: 'alice@example.test' },
      })
    );

    const client = new APIClient({ baseUrl: '', fetchImpl: fetchMock });
    const auth = new AuthService(client);
    auth.setMode('live');

    const res = await auth.login({ username: 'alice', password: 'password' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/login');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      username: 'alice',
      password: 'password',
    });
    expect(res.user.username).toBe('alice');
    expect(auth.getToken('live')).toBe('jwt-live-token-123');
  });

  it('sends username/email/password for POST /api/auth/register and does NOT auto-authenticate', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          id: 'u-2',
          username: 'alice',
          email: 'alice@example.test',
        },
        201
      )
    );

    const client = new APIClient({ baseUrl: '', fetchImpl: fetchMock });
    const auth = new AuthService(client);
    auth.setMode('live');

    const res = await auth.register({
      username: 'alice',
      email: 'alice@example.test',
      password: 'password',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/register');
    expect(JSON.parse(String(init?.body))).toEqual({
      username: 'alice',
      email: 'alice@example.test',
      password: 'password',
    });
    expect(res.user.username).toBe('alice');
    // Must not establish an authenticated session automatically
    expect(auth.getToken('live')).toBeNull();
  });

  it('maps minimal backend CatalogMangaDTO (including description) without requiring mock-only fields', () => {
    const mapped = mapCatalogMangaDTO({
      id: 'manga-001',
      title: 'Kurogane Drift',
      author: 'Kenji Morimoto',
      description: 'Industrial rail noir in future Tokyo.',
      genres: ['Seinen', 'Sci-Fi'],
      status: 'ongoing',
      total_chapters: 68,
      cover_url: 'https://cdn.example.test/covers/kurogane.jpg',
    });

    expect(mapped).toEqual({
      id: 'manga-001',
      title: 'Kurogane Drift',
      author: 'Kenji Morimoto',
      description: 'Industrial rail noir in future Tokyo.',
      genres: ['Seinen', 'Sci-Fi'],
      status: 'ongoing',
      total_chapters: 68,
      cover_url: 'https://cdn.example.test/covers/kurogane.jpg',
      cover_fallback: undefined,
    });

    // Rejects unsafe cover URLs
    const unsafe = mapCatalogMangaDTO({
      id: 'manga-002',
      title: 'Unsafe Cover',
      author: 'Tester',
      cover_url: 'javascript:alert(1)',
    });
    expect(unsafe.cover_url).toBeUndefined();
  });

  it('rejects blank catalog queries without sending an HTTP request', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = new APIClient({ baseUrl: '', fetchImpl: fetchMock });
    const catalog = new CatalogService(client);
    catalog.setMode('live');

    await expect(catalog.listManga({ q: '   ', limit: 20, offset: 0 })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      status: 400,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps flat backend LibraryItemDTO without assuming a nested manga object', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse([
        {
          manga_id: 'manga-001',
          title: 'Kurogane Drift',
          status: 'reading',
          chapter: 11,
          total_chapters: 68,
          version: 3,
          added_at: '2026-10-01T10:00:00Z',
          updated_at: '2026-12-09T18:10:00Z',
          entry_id: 'ent-42',
        },
      ])
    );

    const client = new APIClient({
      baseUrl: '',
      tokenGetter: () => 'live-token',
      fetchImpl: fetchMock,
    });
    const lib = new LibraryService(client);
    lib.setMode('live');

    const entries = await lib.getLibrary();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      manga_id: 'manga-001',
      title: 'Kurogane Drift',
      status: 'reading',
      chapter: 11,
      total_chapters: 68,
      version: 3,
      added_at: '2026-10-01T10:00:00Z',
      updated_at: '2026-12-09T18:10:00Z',
      entry_id: 'ent-42',
    });
  });

  it('sends { chapter, expected_version } (not current_chapter) on PUT progress and merges partial response', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      // Realistic partial PUT response without title, total_chapters, or added_at
      jsonResponse({
        manga_id: 'manga-001',
        chapter: 12,
        version: 2,
        updated_at: '2026-12-10T06:00:00Z',
      })
    );

    const client = new APIClient({
      baseUrl: '',
      tokenGetter: () => 'live-token',
      fetchImpl: fetchMock,
    });
    const lib = new LibraryService(client);
    lib.setMode('live');

    const existing = mapLibraryItemDTO({
      manga_id: 'manga-001',
      title: 'Kurogane Drift',
      status: 'reading',
      chapter: 11,
      total_chapters: 68,
      version: 1,
      added_at: '2026-10-01T10:00:00Z',
      updated_at: '2026-12-09T18:10:00Z',
    });

    const updated = await lib.updateProgress(
      'manga-001',
      { chapter: 12, expected_version: 1 },
      existing
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/library/manga-001/progress');
    expect(init?.method).toBe('PUT');
    const sentBody = JSON.parse(String(init?.body));
    expect(sentBody).toEqual({ chapter: 12, expected_version: 1 });
    expect('current_chapter' in sentBody).toBe(false);

    // Partial response must preserve existing metadata
    expect(updated.title).toBe('Kurogane Drift');
    expect(updated.total_chapters).toBe(68);
    expect(updated.added_at).toBe('2026-10-01T10:00:00Z');
    expect(updated.chapter).toBe(12);
    expect(updated.version).toBe(2);
  });

  it('includes optional expected_entry_id on PUT progress when provided (MH-004B readiness)', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ manga_id: 'manga-001', chapter: 13, version: 3, entry_id: 'ent-99' })
    );

    const client = new APIClient({
      baseUrl: '',
      tokenGetter: () => 'live-token',
      fetchImpl: fetchMock,
    });
    const lib = new LibraryService(client);
    lib.setMode('live');

    await lib.updateProgress('manga-001', {
      chapter: 13,
      expected_version: 2,
      expected_entry_id: 'ent-99',
    });

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sentBody).toEqual({
      chapter: 13,
      expected_version: 2,
      expected_entry_id: 'ent-99',
    });
  });

  it('preserves existing metadata when merging partial PATCH /api/library/:manga_id response', () => {
    const existing = mapLibraryItemDTO(
      {
        manga_id: 'manga-001',
        title: 'Kurogane Drift',
        status: 'reading',
        chapter: 64,
        total_chapters: 68,
        version: 5,
        added_at: '2026-10-01T10:00:00Z',
        updated_at: '2026-12-09T18:10:00Z',
        entry_id: 'ent-7',
      },
      { cover_url: '/src/assets/images/cover_kurogane_drift_1796910872382.jpg', author: 'Kenji Morimoto' }
    );

    const merged = mergePartialLibraryEntry(
      existing,
      {
        manga_id: 'manga-001',
        status: 'completed',
        version: 6,
        updated_at: '2026-12-10T06:15:00Z',
      },
      'manga-001'
    );

    expect(merged).toEqual({
      ...existing,
      status: 'completed',
      version: 6,
      updated_at: '2026-12-10T06:15:00Z',
    });
  });

  it('decodes nested Go backend 409 progress conflict envelope with authoritative current snapshot', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          error: {
            code: 'conflict',
            message: 'reading progress version does not match',
          },
          current: {
            manga_id: 'manga-001',
            chapter: 12,
            version: 2,
          },
        },
        409
      )
    );

    const client = new APIClient({
      baseUrl: '',
      tokenGetter: () => 'live-token',
      fetchImpl: fetchMock,
    });
    const lib = new LibraryService(client);
    lib.setMode('live');

    let caught: unknown;
    try {
      await lib.updateProgress('manga-001', { chapter: 14, expected_version: 1 });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    const appErr = caught as AppError;
    expect(appErr.code).toBe('VERSION_CONFLICT');
    expect(appErr.status).toBe(409);
    expect(appErr.backendCode).toBe('conflict');
    expect(appErr.message).toBe('reading progress version does not match');
    expect(appErr.conflictSnapshot).toEqual({
      manga_id: 'manga-001',
      chapter: 12,
      version: 2,
      status: undefined,
      entry_id: undefined,
      updated_at: undefined,
    });
  });

  it('distinguishes 409 duplicate library entry on POST /api/library from progress conflicts', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          error: {
            code: 'conflict',
            message: 'manga already in library',
          },
        },
        409
      )
    );

    const client = new APIClient({
      baseUrl: '',
      tokenGetter: () => 'live-token',
      fetchImpl: fetchMock,
    });
    const lib = new LibraryService(client);
    lib.setMode('live');

    await expect(
      lib.addToLibrary({ manga_id: 'manga-001', status: 'reading' })
    ).rejects.toMatchObject({
      code: 'DUPLICATE_LIBRARY_ENTRY',
      status: 409,
      backendCode: 'conflict',
      message: 'manga already in library',
    });
  });

  it('keeps MockDataAdapter aligned with live REST semantics (username login, sessionless register, nonblank q, duplicate vs progress 409, partial writes)', async () => {
    const { mockAdapter } = await import('../services/mockAdapter');
    mockAdapter.reset();

    // Register returns created user without token
    const reg = await mockAdapter.register({
      username: 'new_reader',
      email: 'new_reader@example.test',
      password: 'password123',
    });
    expect(reg.user.username).toBe('new_reader');
    expect('token' in reg).toBe(false);

    // Login uses username + password; newly registered user starts with an isolated empty library (WEB-17)
    const login = await mockAdapter.login({
      username: 'new_reader',
      password: 'password123',
    });
    expect(login.user.username).toBe('new_reader');
    expect(login.token).toBeTruthy();
    expect(await mockAdapter.getLibrary()).toEqual([]);

    // Blank search query rejected
    await expect(mockAdapter.listManga({ q: '   ' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      status: 400,
    });

    // Sign in as seeded demo account `alice` to verify duplicate 409, version conflict 409, and partial PUT
    await mockAdapter.login({ username: 'alice', password: 'password' });

    // Duplicate library entry returns DUPLICATE_LIBRARY_ENTRY (409)
    await expect(
      mockAdapter.addToLibrary({ manga_id: 'mng-kurogane-drift', status: 'reading' })
    ).rejects.toMatchObject({
      code: 'DUPLICATE_LIBRARY_ENTRY',
      status: 409,
    });

    // Progress update with stale version returns VERSION_CONFLICT with current snapshot
    await expect(
      mockAdapter.updateProgress('mng-kurogane-drift', {
        chapter: 66,
        expected_version: 1,
      })
    ).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
      status: 409,
      conflictSnapshot: {
        manga_id: 'mng-kurogane-drift',
        chapter: 64,
        version: 5,
      },
    });

    // Successful PUT returns partial record (omitting title)
    const partialPut = await mockAdapter.updateProgress('mng-kurogane-drift', {
      chapter: 65,
      expected_version: 5,
    });
    expect(partialPut.chapter).toBe(65);
    expect(partialPut.version).toBe(6);
    expect(partialPut.title).toBeUndefined();
  });
});
