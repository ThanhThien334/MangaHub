import {
  AddLibraryRequest,
  AppError,
  AuthResponse,
  CatalogMangaDTO,
  DiscussionMessage,
  DiscussionRoom,
  Genre,
  HealthResponse,
  LibraryItemDTO,
  LoginRequest,
  MangaQueryParams,
  NotificationItem,
  PartialLibraryUpdateDTO,
  RegisterRequest,
  RegisterResponse,
  SimulatedFaultType,
  UpdateLibraryRequest,
  UpdateProgressRequest,
  User,
} from '../types/models';
import {
  INITIAL_MOCK_LIBRARY_DTOS,
  INITIAL_MOCK_NOTIFICATIONS,
  INITIAL_MOCK_ROOMS,
  MOCK_DEMO_USER,
  MOCK_GENRES,
  MOCK_MANGA_CATALOG_DTOS,
} from './mockData';

const STORAGE_KEY_LIBRARIES_BY_USER = 'mangahub_mock_libraries_by_user_v3';
const STORAGE_KEY_NOTIFICATIONS = 'mangahub_mock_notifications_v2';
const STORAGE_KEY_MESSAGES = 'mangahub_mock_messages_v2';

const delay = (ms: number) => new Promise((resolve) => globalThis.setTimeout(resolve, ms));

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function hasStorage(): boolean {
  try {
    return typeof globalThis.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

class MockDataAdapter {
  private users: Map<string, { user: User; password: string }> = new Map();
  private activeUser: User | null = null;
  /**
   * WEB-17: Personal library state is strictly scoped by mock user ID so
   * switching mock accounts never exposes another user's personal library.
   */
  private librariesByUser: Record<string, LibraryItemDTO[]> = {};
  private notifications: NotificationItem[] = [];
  private rooms: DiscussionRoom[] = clone(INITIAL_MOCK_ROOMS);
  private messages: Record<string, DiscussionMessage[]> = {};
  private simulatedFault: SimulatedFaultType = 'none';
  private delayOverrideMs: number | null = null;

  /**
   * WEB-16: Reads the authoritative session epoch so delayed mock operations
   * reject and do NOT mutate state if the session changed mid-flight.
   */
  private epochGetter: () => number = () => 0;

  constructor() {
    this.seedUsers();
    this.hydrate();
  }

  public setEpochGetter(getter: () => number): void {
    this.epochGetter = getter;
  }

  /**
   * Test/dev helper to customize mock latency deterministically in regression tests.
   */
  public setDelayOverride(ms: number | null): void {
    this.delayOverrideMs = ms;
  }

  private seedUsers(): void {
    this.users.clear();
    this.users.set(MOCK_DEMO_USER.username.toLowerCase(), {
      user: clone(MOCK_DEMO_USER),
      password: 'password',
    });
  }

  private createDefaultLibrariesMap(): Record<string, LibraryItemDTO[]> {
    return {
      [MOCK_DEMO_USER.id]: clone(INITIAL_MOCK_LIBRARY_DTOS),
    };
  }

  private hydrate(): void {
    if (!hasStorage()) {
      this.librariesByUser = this.createDefaultLibrariesMap();
      this.notifications = clone(INITIAL_MOCK_NOTIFICATIONS);
      this.messages = {};
      return;
    }

    try {
      const savedLibs = globalThis.localStorage.getItem(STORAGE_KEY_LIBRARIES_BY_USER);
      this.librariesByUser = savedLibs
        ? (JSON.parse(savedLibs) as Record<string, LibraryItemDTO[]>)
        : this.createDefaultLibrariesMap();
      if (!this.librariesByUser[MOCK_DEMO_USER.id]) {
        this.librariesByUser[MOCK_DEMO_USER.id] = clone(INITIAL_MOCK_LIBRARY_DTOS);
      }

      const savedNotifs = globalThis.localStorage.getItem(STORAGE_KEY_NOTIFICATIONS);
      this.notifications = savedNotifs
        ? (JSON.parse(savedNotifs) as NotificationItem[])
        : clone(INITIAL_MOCK_NOTIFICATIONS);

      const savedMessages = globalThis.localStorage.getItem(STORAGE_KEY_MESSAGES);
      this.messages = savedMessages
        ? Object.fromEntries(
            Object.entries(JSON.parse(savedMessages) as Record<string, DiscussionMessage[]>).map(
              ([roomId, messages]) => [roomId, messages.filter((message) => message.id.startsWith('msg_sim_'))]
            )
          )
        : {};
    } catch {
      this.librariesByUser = this.createDefaultLibrariesMap();
      this.notifications = clone(INITIAL_MOCK_NOTIFICATIONS);
      this.messages = {};
    }
  }

  private persist(): void {
    if (!hasStorage()) return;
    try {
      globalThis.localStorage.setItem(
        STORAGE_KEY_LIBRARIES_BY_USER,
        JSON.stringify(this.librariesByUser)
      );
      globalThis.localStorage.setItem(STORAGE_KEY_NOTIFICATIONS, JSON.stringify(this.notifications));
      globalThis.localStorage.setItem(STORAGE_KEY_MESSAGES, JSON.stringify(this.messages));
    } catch {
      // Ignore storage quota errors in restricted environments.
    }
  }

  public reset(): void {
    this.seedUsers();
    this.activeUser = null;
    this.librariesByUser = this.createDefaultLibrariesMap();
    this.notifications = clone(INITIAL_MOCK_NOTIFICATIONS);
    this.rooms = clone(INITIAL_MOCK_ROOMS);
    this.messages = {};
    this.simulatedFault = 'none';
    this.delayOverrideMs = null;
    this.persist();
  }

  public setActiveDemoUser(): User {
    const demo = this.users.get(MOCK_DEMO_USER.username.toLowerCase())?.user || MOCK_DEMO_USER;
    this.activeUser = clone(demo);
    return clone(demo);
  }

  public clearActiveUser(): void {
    this.activeUser = null;
  }

  public getActiveUser(): User | null {
    return this.activeUser ? clone(this.activeUser) : null;
  }

  public setSimulatedFault(fault: SimulatedFaultType): void {
    this.simulatedFault = fault;
  }

  public getSimulatedFault(): SimulatedFaultType {
    return this.simulatedFault;
  }

  private assertEpochCurrent(capturedEpoch: number): void {
    if (capturedEpoch !== this.epochGetter()) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Ignored stale mock operation from a previous session.',
        retryable: false,
      });
    }
  }

  private requireActiveUserId(): string {
    if (!this.activeUser) {
      throw new AppError({
        code: 'UNAUTHORIZED',
        status: 401,
        backendCode: 'unauthorized',
        message: 'Authentication required. Please sign in to access your MangaHub library.',
        retryable: false,
      });
    }
    if (!this.librariesByUser[this.activeUser.id]) {
      this.librariesByUser[this.activeUser.id] = [];
    }
    return this.activeUser.id;
  }

  private getActiveUserLibraryRef(): LibraryItemDTO[] {
    const userId = this.requireActiveUserId();
    return this.librariesByUser[userId];
  }

  private async maybeInjectFault(
    scope: 'auth' | 'catalog' | 'manga_detail' | 'library' | 'library_add' | 'progress' | 'health',
    capturedEpoch: number
  ): Promise<void> {
    const waitMs =
      this.delayOverrideMs !== null
        ? this.delayOverrideMs
        : this.simulatedFault === 'loading'
          ? 1400
          : 100;

    if (waitMs > 0) {
      await delay(waitMs);
    }

    // WEB-16: Abort immediately if the session epoch changed while delayed
    this.assertEpochCurrent(capturedEpoch);

    if (this.simulatedFault === 'loading') {
      return;
    }

    if (this.simulatedFault === 'connection_failure') {
      throw new AppError({
        code: 'CONNECTION_FAILURE',
        message: 'Simulated connection failure: unable to reach the Go REST backend.',
        retryable: true,
      });
    }

    if (this.simulatedFault === 'unauthorized' && scope !== 'auth' && scope !== 'health') {
      throw new AppError({
        code: 'UNAUTHORIZED',
        status: 401,
        backendCode: 'unauthorized',
        message: 'Simulated 401 Unauthorized: Bearer JWT token expired or invalid.',
        retryable: false,
      });
    }

    if (
      this.simulatedFault === 'catalog_unavailable' &&
      (scope === 'catalog' || scope === 'manga_detail')
    ) {
      throw new AppError({
        code: 'CATALOG_UNAVAILABLE',
        status: 503,
        backendCode: 'catalog_unavailable',
        message: 'Simulated 503 Service Unavailable: upstream gRPC Catalog Service is unreachable.',
        retryable: true,
      });
    }

    if (this.simulatedFault === 'manga_not_found' && scope === 'manga_detail') {
      throw new AppError({
        code: 'MANGA_NOT_FOUND',
        status: 404,
        backendCode: 'not_found',
        message: 'Simulated 404 Not Found: manga record does not exist in catalog.',
        retryable: false,
      });
    }

    if (this.simulatedFault === 'duplicate_entry' && scope === 'library_add') {
      throw new AppError({
        code: 'DUPLICATE_LIBRARY_ENTRY',
        status: 409,
        backendCode: 'duplicate',
        message: 'Simulated 409 Conflict: manga is already in your personal library.',
        retryable: false,
      });
    }

    if (
      this.simulatedFault === 'invalid_input' &&
      (scope === 'library' || scope === 'library_add' || scope === 'progress' || scope === 'auth')
    ) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        backendCode: 'invalid_input',
        message: 'Simulated 400 Bad Request: input failed backend validation rules.',
        fieldErrors: {
          chapter: 'Chapter number must be within valid bounds.',
        },
        retryable: false,
      });
    }

    if (this.simulatedFault === 'version_conflict' && scope === 'progress') {
      const userLib = this.activeUser ? this.librariesByUser[this.activeUser.id] || [] : [];
      const sample = userLib[0];
      throw new AppError({
        code: 'VERSION_CONFLICT',
        status: 409,
        backendCode: 'conflict',
        message: 'reading progress version does not match',
        conflictSnapshot: {
          manga_id: sample?.manga_id || 'mng-kurogane-drift',
          chapter: (sample?.chapter ?? 10) + 1,
          version: (sample?.version ?? 1) + 1,
          status: sample?.status || 'reading',
        },
        retryable: true,
      });
    }
  }

  /**
   * Matches POST /api/auth/login -> { username, password }
   */
  public async login(req: LoginRequest, capturedEpoch = this.epochGetter()): Promise<AuthResponse> {
    await this.maybeInjectFault('auth', capturedEpoch);
    const username = req.username.trim();
    if (username.length < 3 || req.password.length < 6) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        backendCode: 'invalid_input',
        message: 'Provide a valid username (min 3 characters) and password (min 6 characters).',
        fieldErrors: {
          username: username.length < 3 ? 'Username must be at least 3 characters.' : '',
          password: req.password.length < 6 ? 'Password must be at least 6 characters.' : '',
        },
      });
    }

    this.assertEpochCurrent(capturedEpoch);

    const existing = this.users.get(username.toLowerCase());
    let authenticatedUser: User;

    if (existing) {
      if (existing.password !== req.password) {
        throw new AppError({
          code: 'UNAUTHORIZED',
          status: 401,
          backendCode: 'invalid_credentials',
          message: 'Invalid username or password.',
        });
      }
      authenticatedUser = clone(existing.user);
    } else {
      const created: User = {
        id: `usr_mock_${username.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}`,
        username,
        email: `${username}@example.test`,
        display_name: username,
        created_at: new Date().toISOString(),
      };
      this.users.set(username.toLowerCase(), { user: created, password: req.password });
      // New mock accounts start with an isolated empty library
      if (!this.librariesByUser[created.id]) {
        this.librariesByUser[created.id] = [];
      }
      authenticatedUser = clone(created);
    }

    this.assertEpochCurrent(capturedEpoch);
    this.activeUser = clone(authenticatedUser);
    if (!this.librariesByUser[authenticatedUser.id]) {
      this.librariesByUser[authenticatedUser.id] = [];
    }
    this.persist();

    return {
      token: `mock_session_${authenticatedUser.id}_${Date.now()}`,
      user: clone(authenticatedUser),
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  /**
   * Matches POST /api/auth/register -> { username, email, password }
   * Returns created user ONLY (does not establish an authenticated session).
   */
  public async register(
    req: RegisterRequest,
    capturedEpoch = this.epochGetter()
  ): Promise<RegisterResponse> {
    await this.maybeInjectFault('auth', capturedEpoch);
    const username = req.username.trim();
    const email = req.email.trim();
    const fieldErrors: Record<string, string> = {};

    if (username.length < 3) {
      fieldErrors.username = 'Username must be at least 3 characters.';
    }
    if (!email.includes('@')) {
      fieldErrors.email = 'Enter a valid email address.';
    }
    if (req.password.length < 8) {
      fieldErrors.password = 'Password must be at least 8 characters.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        backendCode: 'invalid_input',
        message: 'Please correct the highlighted registration fields.',
        fieldErrors,
      });
    }

    if (this.users.has(username.toLowerCase())) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 409,
        backendCode: 'conflict',
        message: `Username "${username}" is already registered.`,
        fieldErrors: { username: 'This username is already taken.' },
      });
    }

    this.assertEpochCurrent(capturedEpoch);

    const created: User = {
      id: `usr_mock_${username.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now().toString(36)}`,
      username,
      email,
      display_name: username,
      created_at: new Date().toISOString(),
    };
    this.users.set(username.toLowerCase(), { user: created, password: req.password });
    this.librariesByUser[created.id] = [];
    this.persist();

    return { user: clone(created) };
  }

  public async getMe(capturedEpoch = this.epochGetter()): Promise<User> {
    await this.maybeInjectFault('auth', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);
    if (!this.activeUser) {
      throw new AppError({
        code: 'UNAUTHORIZED',
        status: 401,
        backendCode: 'unauthorized',
        message: 'No active mock session.',
      });
    }
    return clone(this.activeUser);
  }

  public async listManga(
    params: MangaQueryParams,
    capturedEpoch = this.epochGetter()
  ): Promise<{ items: CatalogMangaDTO[]; total: number; limit: number; offset: number }> {
    await this.maybeInjectFault('catalog', capturedEpoch);
    const q = (params.q || '').trim().toLowerCase();
    if (!q) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        backendCode: 'invalid_input',
        message: 'Catalog search requires a nonblank query parameter (q).',
      });
    }

    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;

    if (this.simulatedFault === 'empty') {
      return { items: [], total: 0, limit, offset };
    }

    const genre = (params.genre || '').trim().toLowerCase();

    const filtered = MOCK_MANGA_CATALOG_DTOS.filter((item) => {
      const matchesQuery =
        item.title.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.genres || []).some((g) => g.toLowerCase().includes(q));

      const matchesGenre =
        !genre ||
        genre === 'all' ||
        (item.genres || []).some(
          (g) => g.toLowerCase() === genre || g.toLowerCase().replace(/\s+/g, '-') === genre
        );

      return matchesQuery && matchesGenre;
    });

    this.assertEpochCurrent(capturedEpoch);
    return {
      items: clone(filtered.slice(offset, offset + limit)),
      total: filtered.length,
      limit,
      offset,
    };
  }

  public async getMangaById(
    id: string,
    capturedEpoch = this.epochGetter()
  ): Promise<CatalogMangaDTO> {
    await this.maybeInjectFault('manga_detail', capturedEpoch);
    const found = MOCK_MANGA_CATALOG_DTOS.find((item) => item.id === id);
    if (!found) {
      throw new AppError({
        code: 'MANGA_NOT_FOUND',
        status: 404,
        backendCode: 'not_found',
        message: `Manga "${id}" was not found in the catalog.`,
      });
    }
    this.assertEpochCurrent(capturedEpoch);
    return clone(found);
  }

  public async listGenres(capturedEpoch = this.epochGetter()): Promise<Genre[]> {
    await this.maybeInjectFault('catalog', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);
    if (this.simulatedFault === 'empty') {
      return [];
    }
    return clone(MOCK_GENRES);
  }

  public async getLibrary(capturedEpoch = this.epochGetter()): Promise<LibraryItemDTO[]> {
    const targetUserId = this.activeUser?.id;
    await this.maybeInjectFault('library', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);
    const activeId = this.requireActiveUserId();
    if (targetUserId && activeId !== targetUserId) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Mock account changed during library request.',
      });
    }
    if (this.simulatedFault === 'empty') {
      return [];
    }
    return clone(this.librariesByUser[activeId] || []);
  }

  public async addToLibrary(
    req: AddLibraryRequest,
    capturedEpoch = this.epochGetter()
  ): Promise<LibraryItemDTO> {
    const targetUserId = this.activeUser?.id;
    await this.maybeInjectFault('library_add', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);

    const activeId = this.requireActiveUserId();
    if (targetUserId && activeId !== targetUserId) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Mock account changed during add-to-library request.',
      });
    }

    const manga = MOCK_MANGA_CATALOG_DTOS.find((m) => m.id === req.manga_id);
    if (!manga) {
      throw new AppError({
        code: 'MANGA_NOT_FOUND',
        status: 404,
        backendCode: 'not_found',
        message: 'Cannot add entry: referenced manga was not found.',
      });
    }

    const userLibrary = this.librariesByUser[activeId];
    const existing = userLibrary.find((e) => e.manga_id === req.manga_id);
    if (existing) {
      throw new AppError({
        code: 'DUPLICATE_LIBRARY_ENTRY',
        status: 409,
        backendCode: 'duplicate',
        message: `"${manga.title}" is already in your personal library.`,
        retryable: false,
      });
    }

    const total = manga.total_chapters ?? 0;
    const now = new Date().toISOString();
    const created: LibraryItemDTO = {
      manga_id: req.manga_id,
      title: manga.title,
      status: req.status,
      chapter:
        req.status === 'completed'
          ? total
          : Math.max(0, Math.min(total || 9999, req.chapter ?? 0)),
      total_chapters: total,
      version: 1,
      added_at: now,
      updated_at: now,
    };

    this.librariesByUser[activeId] = [created, ...userLibrary];
    this.persist();
    return clone(created);
  }

  public async updateLibraryEntry(
    mangaId: string,
    req: UpdateLibraryRequest,
    capturedEpoch = this.epochGetter()
  ): Promise<PartialLibraryUpdateDTO> {
    const targetUserId = this.activeUser?.id;
    await this.maybeInjectFault('library', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);

    const activeId = this.requireActiveUserId();
    if (targetUserId && activeId !== targetUserId) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Mock account changed during library update.',
      });
    }

    const userLibrary = this.librariesByUser[activeId];
    const entry = userLibrary.find((e) => e.manga_id === mangaId);
    if (!entry) {
      throw new AppError({
        code: 'MANGA_NOT_FOUND',
        status: 404,
        backendCode: 'not_found',
        message: 'Library entry not found.',
      });
    }

    entry.status = req.status;
    if (req.status === 'completed' && entry.total_chapters) {
      entry.chapter = entry.total_chapters;
    }
    entry.version += 1;
    entry.updated_at = new Date().toISOString();
    this.persist();

    return {
      manga_id: entry.manga_id,
      status: entry.status,
      chapter: entry.chapter,
      version: entry.version,
      updated_at: entry.updated_at,
    };
  }

  public async deleteLibraryEntry(
    mangaId: string,
    capturedEpoch = this.epochGetter()
  ): Promise<void> {
    const targetUserId = this.activeUser?.id;
    await this.maybeInjectFault('library', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);

    const activeId = this.requireActiveUserId();
    if (targetUserId && activeId !== targetUserId) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Mock account changed during library delete.',
      });
    }

    const userLibrary = this.librariesByUser[activeId];
    const before = userLibrary.length;
    this.librariesByUser[activeId] = userLibrary.filter((e) => e.manga_id !== mangaId);
    if (this.librariesByUser[activeId].length === before) {
      throw new AppError({
        code: 'MANGA_NOT_FOUND',
        status: 404,
        backendCode: 'not_found',
        message: 'Library entry could not be deleted because it does not exist.',
      });
    }
    this.persist();
  }

  public async updateProgress(
    mangaId: string,
    req: UpdateProgressRequest,
    capturedEpoch = this.epochGetter()
  ): Promise<PartialLibraryUpdateDTO> {
    const targetUserId = this.activeUser?.id;
    await this.maybeInjectFault('progress', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);

    const activeId = this.requireActiveUserId();
    if (targetUserId && activeId !== targetUserId) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Mock account changed during progress update.',
      });
    }

    const userLibrary = this.librariesByUser[activeId];
    const entry = userLibrary.find((e) => e.manga_id === mangaId);
    if (!entry) {
      throw new AppError({
        code: 'MANGA_NOT_FOUND',
        status: 404,
        backendCode: 'not_found',
        message: 'Cannot update progress: manga is not in your personal library.',
      });
    }

    const maxChapters = entry.total_chapters ?? 9999;

    if (!Number.isFinite(req.chapter) || req.chapter < 0 || req.chapter > maxChapters) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        backendCode: 'invalid_input',
        message: `Chapter must be between 0 and ${maxChapters}.`,
        fieldErrors: {
          chapter: `Enter a value between 0 and ${maxChapters}.`,
        },
      });
    }

    if (
      req.expected_version !== entry.version ||
      (req.expected_entry_id !== undefined &&
        entry.entry_id !== undefined &&
        req.expected_entry_id !== entry.entry_id)
    ) {
      throw new AppError({
        code: 'VERSION_CONFLICT',
        status: 409,
        backendCode: 'conflict',
        message: 'reading progress version does not match',
        conflictSnapshot: {
          manga_id: entry.manga_id,
          chapter: entry.chapter,
          version: entry.version,
          status: entry.status,
          entry_id: entry.entry_id,
          updated_at: entry.updated_at,
        },
        retryable: true,
      });
    }

    entry.chapter = Math.floor(req.chapter);
    if (entry.chapter >= maxChapters && maxChapters > 0) {
      entry.status = 'completed';
    } else if (entry.chapter > 0 && entry.status === 'plan_to_read') {
      entry.status = 'reading';
    }

    entry.version += 1;
    entry.updated_at = new Date().toISOString();
    this.persist();

    return {
      manga_id: entry.manga_id,
      chapter: entry.chapter,
      status: entry.status,
      version: entry.version,
      updated_at: entry.updated_at,
    };
  }

  public async bumpVersionRemotely(mangaId: string): Promise<LibraryItemDTO | null> {
    if (!this.activeUser) return null;
    const userLibrary = this.getActiveUserLibraryRef();
    const entry = userLibrary.find((e) => e.manga_id === mangaId);
    if (!entry) return null;
    entry.version += 1;
    entry.chapter = Math.min(entry.total_chapters ?? entry.chapter + 1, entry.chapter + 1);
    entry.updated_at = new Date().toISOString();
    this.persist();
    return clone(entry);
  }

  public async getHealth(capturedEpoch = this.epochGetter()): Promise<HealthResponse> {
    const started = performance.now();
    await this.maybeInjectFault('health', capturedEpoch);
    this.assertEpochCurrent(capturedEpoch);
    const latency = Math.max(4, Math.round(performance.now() - started));

    if (this.simulatedFault === 'catalog_unavailable') {
      return {
        status: 'degraded',
        service: 'mangahub-api (simulated)',
        version: 'mock-adapter',
        timestamp: new Date().toISOString(),
        source: 'simulated',
        latency_ms: latency,
        dependencies: {
          sqlite: 'ok',
          grpc_catalog: 'unavailable',
        },
      };
    }

    return {
      status: 'ok',
      service: 'mangahub-api (simulated)',
      version: 'mock-adapter',
      timestamp: new Date().toISOString(),
      source: 'simulated',
      latency_ms: latency,
      dependencies: {
        sqlite: 'ok',
        grpc_catalog: 'ok',
      },
    };
  }

  public async listNotifications(): Promise<NotificationItem[]> {
    await delay(80);
    if (this.simulatedFault === 'empty') {
      return [];
    }
    return clone(this.notifications);
  }

  public async markNotificationRead(id: string): Promise<NotificationItem[]> {
    this.notifications = this.notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
    this.persist();
    return clone(this.notifications);
  }

  public async markAllNotificationsRead(): Promise<NotificationItem[]> {
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.persist();
    return clone(this.notifications);
  }

  public async simulateIncomingChapterRelease(): Promise<NotificationItem> {
    const candidates = MOCK_MANGA_CATALOG_DTOS.filter((m) => m.status === 'ongoing');
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || MOCK_MANGA_CATALOG_DTOS[0];
    const existingMax = this.notifications
      .filter((n) => n.manga_id === chosen.id)
      .reduce((max, n) => Math.max(max, n.chapter_number), chosen.total_chapters ?? 1);
    const nextChapter = existingMax + 1;

    const item: NotificationItem = {
      id: `ntf_sim_${Date.now().toString(36)}`,
      manga_id: chosen.id,
      manga_title: chosen.title,
      chapter_number: nextChapter,
      chapter_title: `Simulated Release #${nextChapter}`,
      received_at: new Date().toISOString(),
      read: false,
      source: 'simulated',
      transport_label: 'Simulated UDP Feed',
    };

    this.notifications = [item, ...this.notifications];
    this.persist();
    return clone(item);
  }

  public async listRooms(): Promise<DiscussionRoom[]> {
    await delay(80);
    if (this.simulatedFault === 'empty') {
      return [];
    }
    return clone(this.rooms);
  }

  public async listMessages(roomId: string): Promise<DiscussionMessage[]> {
    await delay(60);
    if (this.simulatedFault === 'empty') {
      return [];
    }
    return clone(this.messages[roomId] || []);
  }

  public async postMessage(
    roomId: string,
    content: string,
    author: User | null,
    options?: { isSpoiler?: boolean; chapterRef?: number }
  ): Promise<DiscussionMessage> {
    const trimmed = content.trim();
    if (!trimmed) {
      throw new AppError({
        code: 'INVALID_INPUT',
        status: 400,
        message: 'Message cannot be empty.',
      });
    }

    const msg: DiscussionMessage = {
      id: `msg_sim_${Date.now().toString(36)}`,
      room_id: roomId,
      author_id: author?.id || this.activeUser?.id || 'guest',
      author_name: author?.username || this.activeUser?.username || 'guest',
      content: trimmed,
      created_at: new Date().toISOString(),
      is_spoiler: options?.isSpoiler,
      chapter_ref: options?.chapterRef,
      source: 'simulated',
    };

    const existing = this.messages[roomId] || [];
    this.messages[roomId] = [...existing, msg];
    this.rooms = this.rooms.map((room) =>
      room.id === roomId ? { ...room, last_activity_at: msg.created_at } : room
    );
    this.persist();
    return clone(msg);
  }
}

export const mockAdapter = new MockDataAdapter();
