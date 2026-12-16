import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APIClient } from '../services/apiClient';
import { AuthService } from '../services/authService';
import { CatalogService } from '../services/catalogService';
import { HealthService } from '../services/healthService';
import { LibraryService } from '../services/libraryService';
import { mockAdapter } from '../services/mockAdapter';
import {
  AppSessionController,
  STORAGE_MODE_KEY,
  StorageLike,
} from '../services/sessionController';
import { AppError } from '../types/models';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createAppHarness(options: {
  fetchImpl?: typeof fetch;
  storage?: StorageLike | null;
  initialMode?: 'mock' | 'live';
  initialBaseUrl?: string;
  envDataMode?: string;
  onUnauthorizedNotice?: () => void;
}) {
  const client = new APIClient({
    baseUrl: options.initialBaseUrl ?? '',
    fetchImpl: options.fetchImpl,
  });
  const auth = new AuthService(client);
  const catalog = new CatalogService(client);
  const library = new LibraryService(client);
  const health = new HealthService(client);

  const controller = new AppSessionController({
    client,
    auth,
    catalog,
    library,
    health,
    storage: options.storage ?? createMemoryStorage(),
    initialMode: options.initialMode,
    initialBaseUrl: options.initialBaseUrl ?? '',
    envDataMode: options.envDataMode,
    onUnauthorizedNotice: options.onUnauthorizedNotice,
  });

  return { client, auth, catalog, library, health, controller };
}

describe('PM Review Regressions (WEB-14, WEB-15, WEB-16, WEB-17)', () => {
  beforeEach(() => {
    mockAdapter.reset();
    mockAdapter.setDelayOverride(0);
  });

  afterEach(() => {
    mockAdapter.setDelayOverride(null);
    mockAdapter.reset();
  });

  describe('WEB-14: Adapter Initialization & Synchronization', () => {
    it('starts directly in live mode with Auth, Catalog, Library, and Health synchronized and authenticates against live fetch', async () => {
      const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === '/api/auth/login') {
          return jsonResponse({
            token: 'live-jwt-direct',
            user: { id: 'u-live-1', username: 'alice', email: 'alice@live.test' },
          });
        }
        if (url === '/api/library') {
          return jsonResponse([
            {
              manga_id: 'live-mng-1',
              title: 'Live Backend Series',
              status: 'reading',
              chapter: 5,
              total_chapters: 40,
              version: 1,
            },
          ]);
        }
        if (url.startsWith('/api/manga?')) {
          return jsonResponse({
            items: [
              {
                id: 'live-mng-1',
                title: 'Live Backend Series',
                author: 'Go Author',
                description: 'Served by live fixture.',
                genres: ['Seinen'],
                status: 'ongoing',
                total_chapters: 40,
              },
            ],
            total: 1,
            limit: 20,
            offset: 0,
          });
        }
        if (url === '/api/health') {
          return jsonResponse({ status: 'ok', service: 'mangahub-go-api' });
        }
        return jsonResponse({ error: { code: 'not_found', message: 'not found' } }, 404);
      });

      const { auth, catalog, library, health, controller } = createAppHarness({
        fetchImpl: fetchMock,
        envDataMode: 'live',
      });

      // Synchronized immediately on initialization (before any effect or call)
      expect(controller.getState().dataMode).toBe('live');
      expect(auth.getMode()).toBe('live');
      expect(catalog.getMode()).toBe('live');
      expect(library.getMode()).toBe('live');
      expect(health.getMode()).toBe('live');

      await controller.bootstrapSession();
      expect(controller.getState().user).toBeNull();

      // Authenticate directly in live mode -> must hit live /api/auth/login, NOT mockAdapter
      const signedIn = await controller.signIn('alice', 'password');
      expect(signedIn.id).toBe('u-live-1');
      expect(auth.getToken('live')).toBe('live-jwt-direct');
      expect(auth.getToken('mock')).toBeNull();

      const catRes = await catalog.listManga({ q: 'Live' });
      const libRes = await controller.refreshLibrary();
      const healthRes = await health.checkHealth();

      expect(catRes.items[0].id).toBe('live-mng-1');
      expect(libRes?.[0].manga_id).toBe('live-mng-1');
      expect(healthRes.source).toBe('live');
      expect(fetchMock.mock.calls.map(([u]) => String(u))).toEqual(
        expect.arrayContaining([
          '/api/auth/login',
          '/api/library',
          '/api/manga?q=Live&limit=20&offset=0',
          '/api/health',
        ])
      );
    });

    it('reloads with live mode persisted in localStorage and authenticates against live adapter', async () => {
      const storage = createMemoryStorage({ [STORAGE_MODE_KEY]: 'live' });
      const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === '/api/auth/login') {
          return jsonResponse({
            token: 'live-jwt-reload',
            user: { id: 'u-reload', username: 'alice' },
          });
        }
        if (url === '/api/library') {
          return jsonResponse([]);
        }
        return jsonResponse({ status: 'ok' });
      });

      // Simulate page reload creating fresh service instances reading persisted storage
      const { auth, catalog, library, health, controller } = createAppHarness({
        fetchImpl: fetchMock,
        storage,
      });

      expect(controller.getState().dataMode).toBe('live');
      expect(auth.getMode()).toBe('live');
      expect(catalog.getMode()).toBe('live');
      expect(library.getMode()).toBe('live');
      expect(health.getMode()).toBe('live');

      await controller.bootstrapSession();
      expect(controller.getState().user).toBeNull();

      const user = await controller.signIn('alice', 'password');
      expect(user.id).toBe('u-reload');
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', expect.anything());
    });

    it('switches mock -> live -> mock keeping all services synchronized and authenticating cleanly after every transition', async () => {
      const storage = createMemoryStorage();
      const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === '/api/auth/login') {
          return jsonResponse({
            token: 'live-jwt-switch',
            user: { id: 'u-live-switch', username: 'alice' },
          });
        }
        if (url === '/api/library') {
          return jsonResponse([
            {
              manga_id: 'live-only-1',
              title: 'Live Only Entry',
              status: 'reading',
              chapter: 2,
              total_chapters: 10,
              version: 1,
            },
          ]);
        }
        return jsonResponse({ status: 'ok' });
      });

      const { auth, catalog, library, health, controller } = createAppHarness({
        fetchImpl: fetchMock,
        storage,
        initialMode: 'mock',
      });

      await controller.bootstrapSession();
      expect(controller.getState().user?.username).toBe('alice');
      expect(auth.getMode()).toBe('mock');
      expect(catalog.getMode()).toBe('mock');
      expect(library.getMode()).toBe('mock');
      expect(health.getMode()).toBe('mock');
      expect(fetchMock).not.toHaveBeenCalled();

      // Transition 1: mock -> live
      controller.setDataMode('live');
      expect(storage.getItem(STORAGE_MODE_KEY)).toBe('live');
      expect(controller.getState().user).toBeNull();
      expect(controller.getState().library).toEqual([]);
      expect(auth.getToken('mock')).toBeNull();
      expect(auth.getMode()).toBe('live');
      expect(catalog.getMode()).toBe('live');
      expect(library.getMode()).toBe('live');
      expect(health.getMode()).toBe('live');

      const liveUser = await controller.signIn('alice', 'password');
      expect(liveUser.id).toBe('u-live-switch');
      const liveLib = await controller.refreshLibrary();
      expect(liveLib?.[0].manga_id).toBe('live-only-1');

      const liveCallsCount = fetchMock.mock.calls.length;
      expect(liveCallsCount).toBeGreaterThanOrEqual(2);

      // Transition 2: live -> mock
      controller.setDataMode('mock');
      expect(storage.getItem(STORAGE_MODE_KEY)).toBe('mock');
      expect(controller.getState().user).toBeNull();
      expect(controller.getState().library).toEqual([]);
      expect(auth.getToken('live')).toBeNull();
      expect(auth.getMode()).toBe('mock');
      expect(catalog.getMode()).toBe('mock');
      expect(library.getMode()).toBe('mock');
      expect(health.getMode()).toBe('mock');

      const mockUser = await controller.signIn('alice', 'password');
      expect(mockUser.id).toBe('usr_mock_01');
      const mockLib = await controller.refreshLibrary();
      expect(mockLib?.some((e) => e.manga_id === 'mng-kurogane-drift')).toBe(true);
      // No additional live fetch calls occurred after switching back to mock
      expect(fetchMock).toHaveBeenCalledTimes(liveCallsCount);
    });
  });

  describe('WEB-15: APIClient HTTP Request Lifecycle Across Body Decoding', () => {
    it('keeps AbortController registered until body decoding completes and rejects stale response if session changes after headers arrive', async () => {
      const bodyDeferred = createDeferred<{ items: string[] }>();
      let capturedSignal: AbortSignal | undefined;

      const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
        capturedSignal = init?.signal ?? undefined;
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: () => bodyDeferred.promise,
          text: async () => '',
        } as unknown as Response;
      });

      const client = new APIClient({
        baseUrl: '',
        tokenGetter: () => 'token-epoch-0',
        fetchImpl: fetchMock,
      });

      const pending = client.request<{ items: string[] }>('/api/library', {
        requiresAuth: true,
        timeoutMs: 5000,
      });

      // Allow fetch() to resolve (headers arrived), while response.json() is still pending
      await Promise.resolve();
      await Promise.resolve();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      // AbortController MUST still be registered during async body decoding
      expect(client.getActiveRequestCount()).toBe(1);
      expect(capturedSignal?.aborted).toBe(false);

      // Session changes AFTER headers arrive but BEFORE JSON decoding completes
      client.advanceSessionEpoch();
      expect(capturedSignal?.aborted).toBe(true);

      // Request rejects immediately with REQUEST_ABORTED and cleans up in finally
      await expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(client.getActiveRequestCount()).toBe(0);

      // Even when the late JSON body finishes resolving, nothing leaks
      bodyDeferred.resolve({ items: ['stale-item'] });
      await Promise.resolve();
      expect(client.getActiveRequestCount()).toBe(0);
    });

    it('rejects stale 401 error and suppresses onUnauthorized when session changes during error body decoding', async () => {
      const errBodyDeferred = createDeferred<unknown>();
      const onUnauthorized = vi.fn();

      const fetchMock = vi.fn<typeof fetch>(async () => {
        return {
          ok: false,
          status: 401,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: () => errBodyDeferred.promise,
          text: async () => '',
        } as unknown as Response;
      });

      const client = new APIClient({
        baseUrl: '',
        tokenGetter: () => 'old-token',
        onUnauthorized,
        fetchImpl: fetchMock,
      });

      const pending = client.request('/api/library', { requiresAuth: true });
      await Promise.resolve();
      await Promise.resolve();

      expect(client.getActiveRequestCount()).toBe(1);

      // Session advances before 401 JSON body finishes decoding
      client.advanceSessionEpoch();
      errBodyDeferred.resolve({ error: { code: 'unauthorized', message: 'expired' } });

      await expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(onUnauthorized).not.toHaveBeenCalled();
      expect(client.getActiveRequestCount()).toBe(0);
    });

    it('enforces timeout during slow response body decoding and cleans up controller in finally', async () => {
      const neverResolvingJson = new Promise<unknown>(() => {
        // Intentionally never settles
      });

      const fetchMock = vi.fn<typeof fetch>(async () => {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: () => neverResolvingJson,
          text: async () => '',
        } as unknown as Response;
      });

      const client = new APIClient({ baseUrl: '', fetchImpl: fetchMock });

      await expect(
        client.request('/api/genres', { timeoutMs: 25 })
      ).rejects.toMatchObject({
        code: 'CONNECTION_FAILURE',
      });

      expect(client.getActiveRequestCount()).toBe(0);
    });
  });

  describe('WEB-16: Shared State Protection Across Application Lifecycle', () => {
    it('prevents a stale live login completion from overwriting a newer session after account or adapter switch', async () => {
      const aliceLoginDeferred = createDeferred<Response>();

      const fetchMock = vi.fn<typeof fetch>((input, init) => {
        const url = String(input);
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (url === '/api/auth/login' && body.username === 'alice') {
          return aliceLoginDeferred.promise;
        }
        if (url === '/api/auth/login' && body.username === 'bob') {
          return Promise.resolve(
            jsonResponse({
              token: 'bob-live-jwt',
              user: { id: 'u-bob', username: 'bob' },
            })
          );
        }
        if (url === '/api/library') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ status: 'ok' }));
      });

      const { auth, controller } = createAppHarness({
        fetchImpl: fetchMock,
        initialMode: 'live',
      });

      // Start alice login (stays pending)
      const alicePending = controller.signIn('alice', 'password');

      // Before alice completes, bob signs in (advancing sessionEpoch)
      const bobUser = await controller.signIn('bob', 'password');
      expect(bobUser.username).toBe('bob');
      expect(controller.getState().user?.username).toBe('bob');
      expect(auth.getToken('live')).toBe('bob-live-jwt');

      // Now alice's old login resolves late
      aliceLoginDeferred.resolve(
        jsonResponse({
          token: 'alice-stale-jwt',
          user: { id: 'u-alice', username: 'alice' },
        })
      );

      await expect(alicePending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });

      // Current session MUST still belong exclusively to bob
      expect(controller.getState().user?.username).toBe('bob');
      expect(auth.getToken('live')).toBe('bob-live-jwt');
    });

    it('prevents stale live library refresh, add, status, progress, delete, and 409 conflict mutations from mutating a newer session', async () => {
      const refreshDeferred = createDeferred<Response>();
      const addDeferred = createDeferred<Response>();
      const statusDeferred = createDeferred<Response>();
      const progressDeferred = createDeferred<Response>();
      const deleteDeferred = createDeferred<Response>();
      const conflictDeferred = createDeferred<Response>();

      let currentAccount: 'alice' | 'bob' = 'alice';
      let libraryGetCalls = 0;

      const fetchMock = vi.fn<typeof fetch>((input, init) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();

        if (url === '/api/auth/login') {
          const body = JSON.parse(String(init?.body));
          currentAccount = body.username;
          return Promise.resolve(
            jsonResponse({
              token: `${body.username}-token`,
              user: { id: `u-${body.username}`, username: body.username },
            })
          );
        }

        if (url === '/api/library' && method === 'GET') {
          libraryGetCalls += 1;
          if (libraryGetCalls === 2) {
            return refreshDeferred.promise;
          }
          return Promise.resolve(
            jsonResponse(
              currentAccount === 'alice'
                ? [
                    {
                      manga_id: 'mng-1',
                      title: 'Alice Title',
                      status: 'reading',
                      chapter: 5,
                      total_chapters: 50,
                      version: 1,
                    },
                  ]
                : [
                    {
                      manga_id: 'mng-bob',
                      title: 'Bob Title',
                      status: 'reading',
                      chapter: 2,
                      total_chapters: 20,
                      version: 1,
                    },
                  ]
            )
          );
        }

        if (url === '/api/library' && method === 'POST') return addDeferred.promise;
        if (url === '/api/library/mng-1' && method === 'PATCH') return statusDeferred.promise;
        if (url === '/api/library/mng-1/progress' && method === 'PUT') {
          const body = JSON.parse(String(init?.body));
          return body.chapter === 99 ? conflictDeferred.promise : progressDeferred.promise;
        }
        if (url === '/api/library/mng-1' && method === 'DELETE') return deleteDeferred.promise;

        return Promise.resolve(jsonResponse({}));
      });

      const { controller } = createAppHarness({
        fetchImpl: fetchMock,
        initialMode: 'live',
      });

      // Sign in as alice & wait for initial library hydration
      await controller.signIn('alice', 'password');
      await vi.waitFor(() => {
        expect(controller.getState().library).toHaveLength(1);
      });
      const aliceEntry = controller.getState().library[0];
      expect(aliceEntry?.manga_id).toBe('mng-1');

      // Fire all 6 operations in flight during alice's session
      const staleRefresh = controller.refreshLibrary();
      const staleAdd = controller.addLibraryEntry({ manga_id: 'mng-new', status: 'plan_to_read' });
      const staleStatus = controller.updateLibraryStatus(
        'mng-1',
        { status: 'completed' },
        aliceEntry
      );
      const staleProgress = controller.updateLibraryProgress(
        'mng-1',
        { chapter: 6, expected_version: 1 },
        aliceEntry
      );
      const staleConflict = controller.updateLibraryProgress(
        'mng-1',
        { chapter: 99, expected_version: 1 },
        aliceEntry
      );
      const staleDelete = controller.deleteLibraryEntry('mng-1');

      // Switch to bob before ANY of alice's operations resolve
      await controller.signIn('bob', 'password');
      await controller.refreshLibrary();
      expect(controller.getState().user?.username).toBe('bob');
      expect(controller.getState().library.map((e) => e.manga_id)).toEqual(['mng-bob']);

      // Now resolve all of alice's old responses late
      refreshDeferred.resolve(
        jsonResponse([
          { manga_id: 'mng-stale', title: 'Stale', status: 'reading', chapter: 1, version: 1 },
        ])
      );
      addDeferred.resolve(
        jsonResponse({
          manga_id: 'mng-new',
          title: 'Stale Add',
          status: 'plan_to_read',
          chapter: 0,
          version: 1,
        })
      );
      statusDeferred.resolve(jsonResponse({ manga_id: 'mng-1', status: 'completed', version: 2 }));
      progressDeferred.resolve(jsonResponse({ manga_id: 'mng-1', chapter: 6, version: 2 }));
      conflictDeferred.resolve(
        jsonResponse(
          {
            error: { code: 'conflict', message: 'reading progress version does not match' },
            current: { manga_id: 'mng-1', chapter: 10, version: 3 },
          },
          409
        )
      );
      deleteDeferred.resolve(new Response(null, { status: 204 }));

      expect(await staleRefresh).toBeNull();
      await expect(staleAdd).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(staleStatus).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(staleProgress).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(staleConflict).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(staleDelete).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });

      // Bob's shared library and conflict state remain completely untouched
      expect(controller.getState().user?.username).toBe('bob');
      expect(controller.getState().library.map((e) => e.manga_id)).toEqual(['mng-bob']);
      expect(controller.getState().progressConflict).toBeNull();
    });

    it('protects shared state and conflict refresh during delayed mock operations when switching accounts or origins', async () => {
      const { controller } = createAppHarness({ initialMode: 'mock' });

      // Fast bootstrap for alice
      await controller.bootstrapSession();
      const aliceInitialEntry = controller
        .getState()
        .library.find((e) => e.manga_id === 'mng-kurogane-drift')!;
      expect(aliceInitialEntry).toBeDefined();

      // Trigger a real 409 conflict for alice
      await expect(
        controller.updateLibraryProgress(
          aliceInitialEntry.manga_id,
          { chapter: 66, expected_version: 1 },
          aliceInitialEntry
        )
      ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
      expect(controller.getState().progressConflict?.mangaId).toBe('mng-kurogane-drift');

      // Enable mock delay to simulate mid-flight delayed mock operations
      mockAdapter.setDelayOverride(40);

      const delayedAdd = controller.addLibraryEntry({
        manga_id: 'mng-clockwork-archivist',
        status: 'reading',
      });
      const delayedStatus = controller.updateLibraryStatus(
        'mng-kurogane-drift',
        { status: 'dropped' },
        aliceInitialEntry
      );
      const delayedProgress = controller.updateLibraryProgress(
        'mng-kurogane-drift',
        { chapter: 65, expected_version: aliceInitialEntry.version },
        aliceInitialEntry
      );
      const delayedDelete = controller.deleteLibraryEntry('mng-kurogane-drift');
      const delayedConflictRefresh = controller.refreshAuthoritativeConflict();

      // Switch to a different mock account (bob) while all delayed mock operations are in flight
      mockAdapter.setDelayOverride(0);
      await controller.register('bob', 'bob@example.test', 'password123');
      await controller.signIn('bob', 'password123');
      await controller.refreshLibrary();

      await expect(delayedAdd).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(delayedStatus).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(delayedProgress).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      await expect(delayedDelete).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(await delayedConflictRefresh).toBeNull();

      // Bob's session has clean empty library and NO leaked conflict from alice
      expect(controller.getState().user?.username).toBe('bob');
      expect(controller.getState().library).toEqual([]);
      expect(controller.getState().progressConflict).toBeNull();

      // Verify delayed operations also did NOT mutate alice's underlying mock library
      await controller.signIn('alice', 'password');
      const aliceReloaded = await controller.refreshLibrary();
      const kurogane = aliceReloaded?.find((e) => e.manga_id === 'mng-kurogane-drift');
      expect(kurogane?.status).toBe('reading');
      expect(kurogane?.chapter).toBe(64);
      expect(aliceReloaded?.some((e) => e.manga_id === 'mng-clockwork-archivist')).toBe(false);

      // Also verify changing backend origin cancels delayed mock operations cleanly
      mockAdapter.setDelayOverride(40);
      const delayedBeforeOriginSwitch = controller.addLibraryEntry({
        manga_id: 'mng-clockwork-archivist',
        status: 'plan_to_read',
      });
      controller.setApiBaseUrl('https://api.mangahub.example.com');
      await expect(delayedBeforeOriginSwitch).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(controller.getState().user).toBeNull();
      expect(controller.getState().library).toEqual([]);
    });
  });

  describe('WEB-17: Mock Account Isolation', () => {
    it('scopes simulated library state per mock user identity so switching accounts never exposes another user library', async () => {
      const { controller } = createAppHarness({ initialMode: 'mock' });

      // 1. Alice has her seeded personal library
      await controller.bootstrapSession();
      expect(controller.getState().user?.username).toBe('alice');
      const aliceIds = controller.getState().library.map((e) => e.manga_id);
      expect(aliceIds).toContain('mng-kurogane-drift');
      expect(aliceIds).not.toContain('mng-clockwork-archivist');

      // 2. Register & sign in as bob -> bob starts with an isolated empty library (never sees alice's titles)
      await controller.register('bob', 'bob@example.test', 'password123');
      await controller.signIn('bob', 'password123');
      const bobInitial = await controller.refreshLibrary();
      expect(bobInitial).toEqual([]);
      expect(controller.getState().library).toEqual([]);

      // 3. Bob adds a title exclusively to his library
      await controller.addLibraryEntry({
        manga_id: 'mng-clockwork-archivist',
        status: 'reading',
        chapter: 4,
      });
      expect(controller.getState().library.map((e) => e.manga_id)).toEqual([
        'mng-clockwork-archivist',
      ]);

      // 4. Switch back to alice -> alice sees her own library and NEVER sees bob's title
      await controller.signIn('alice', 'password');
      const aliceAfter = await controller.refreshLibrary();
      expect(aliceAfter?.map((e) => e.manga_id)).toContain('mng-kurogane-drift');
      expect(aliceAfter?.map((e) => e.manga_id)).not.toContain('mng-clockwork-archivist');

      // 5. Switch back to bob -> bob retains his own isolated library
      await controller.signIn('bob', 'password123');
      const bobAfter = await controller.refreshLibrary();
      expect(bobAfter?.map((e) => e.manga_id)).toEqual(['mng-clockwork-archivist']);
    });
  });
});
