import {
  AddLibraryRequest,
  AppError,
  ConflictSnapshot,
  DataSourceMode,
  LibraryEntry,
  RegisterResponse,
  UpdateLibraryRequest,
  UpdateProgressRequest,
  User,
} from '../types/models';
import { APIClient, DEFAULT_API_BASE_URL, normalizeBackendOrigin } from './apiClient';
import { AuthService } from './authService';
import { CatalogService } from './catalogService';
import { HealthService } from './healthService';
import { LibraryService } from './libraryService';
import { mockAdapter } from './mockAdapter';

export const STORAGE_MODE_KEY = 'mangahub_data_mode';
export const STORAGE_BASE_URL_KEY = 'mangahub_api_base_url';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface ProgressConflictRecord {
  mangaId: string;
  title: string;
  attemptedChapter: number;
  error: AppError;
  snapshot?: ConflictSnapshot;
  authoritativeRefreshed: boolean;
  refreshedEntry?: LibraryEntry;
  sessionEpoch: number;
}

export interface AppSessionState {
  dataMode: DataSourceMode;
  apiBaseUrl: string;
  user: User | null;
  authLoading: boolean;
  sessionEpoch: number;
  library: LibraryEntry[];
  libraryLoading: boolean;
  libraryError: AppError | null;
  progressConflict: ProgressConflictRecord | null;
  refreshingConflict: boolean;
}

export interface AppSessionControllerOptions {
  client: APIClient;
  auth: AuthService;
  catalog: CatalogService;
  library: LibraryService;
  health: HealthService;
  storage?: StorageLike | null;
  initialMode?: DataSourceMode;
  initialBaseUrl?: string;
  envDataMode?: string;
  onUnauthorizedNotice?: () => void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function readPersistedDataMode(
  storage: Pick<StorageLike, 'getItem'> | null = getDefaultStorage(),
  envMode: string | undefined = import.meta.env?.VITE_DATA_MODE as string | undefined
): DataSourceMode {
  try {
    const saved = storage?.getItem(STORAGE_MODE_KEY);
    if (saved === 'mock' || saved === 'live') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return envMode?.trim() === 'live' ? 'live' : 'mock';
}

export function readPersistedBaseUrl(
  storage: Pick<StorageLike, 'getItem'> | null = getDefaultStorage()
): string {
  try {
    const saved = storage?.getItem(STORAGE_BASE_URL_KEY);
    if (saved !== null && saved !== undefined) {
      return normalizeBackendOrigin(saved);
    }
  } catch {
    // Ignore invalid stored origin
  }
  return DEFAULT_API_BASE_URL;
}

/**
 * Authoritative application lifecycle controller coordinating:
 * - Synchronous adapter initialization across auth, catalog, library, and health services (WEB-14)
 * - Epoch-guarded shared state mutations for login, library refresh/add/update/delete, and 409 conflicts (WEB-16)
 * - Clean session & origin isolation on adapter switches, origin updates, logout, and 401 expiry
 */
export class AppSessionController {
  public readonly client: APIClient;
  public readonly auth: AuthService;
  public readonly catalog: CatalogService;
  public readonly library: LibraryService;
  public readonly health: HealthService;

  private readonly storage: StorageLike | null;
  private readonly onUnauthorizedNotice?: () => void;
  private listeners: Set<(state: AppSessionState) => void> = new Set();
  private state: AppSessionState;

  constructor(options: AppSessionControllerOptions) {
    this.client = options.client;
    this.auth = options.auth;
    this.catalog = options.catalog;
    this.library = options.library;
    this.health = options.health;
    this.storage = options.storage === undefined ? getDefaultStorage() : options.storage;
    this.onUnauthorizedNotice = options.onUnauthorizedNotice;

    const initialMode =
      options.initialMode ?? readPersistedDataMode(this.storage, options.envDataMode);
    const initialBaseUrl =
      options.initialBaseUrl !== undefined
        ? normalizeBackendOrigin(options.initialBaseUrl)
        : readPersistedBaseUrl(this.storage);

    // WEB-16: Bind mockAdapter's authoritative epoch check directly to this APIClient
    mockAdapter.setEpochGetter(() => this.client.getSessionEpoch());

    // WEB-14: Synchronize ALL services (including AuthService) immediately on initialization
    this.client.setBaseUrl(initialBaseUrl);
    this.syncAllServicesMode(initialMode);

    this.state = {
      dataMode: initialMode,
      apiBaseUrl: this.client.getBaseUrl(),
      user: null,
      authLoading: initialMode === 'mock' || initialBaseUrl === '',
      sessionEpoch: this.client.getSessionEpoch(),
      library: [],
      libraryLoading: false,
      libraryError: null,
      progressConflict: null,
      refreshingConflict: false,
    };

    // Always read token strictly for the controller's active adapter mode
    this.client.setTokenGetter(() => this.auth.getToken(this.state.dataMode));
    this.client.setUnauthorizedHandler((requestEpoch) => this.handleUnauthorized(requestEpoch));
  }

  private syncAllServicesMode(mode: DataSourceMode): void {
    this.auth.setMode(mode);
    this.catalog.setMode(mode);
    this.library.setMode(mode);
    this.health.setMode(mode);
  }

  public getState(): AppSessionState {
    return this.state;
  }

  public getCurrentSessionEpoch(): number {
    return this.client.getSessionEpoch();
  }

  public isSessionEpochCurrent(epoch: number): boolean {
    return this.client.isEpochCurrent(epoch);
  }

  public subscribe(listener: (state: AppSessionState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setState(patch: Partial<AppSessionState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private isSessionValid(
    reqEpoch: number,
    expectedMode: DataSourceMode,
    expectedOrigin: string,
    expectedUserId?: string
  ): boolean {
    if (!this.client.isEpochCurrent(reqEpoch)) return false;
    if (this.state.dataMode !== expectedMode) return false;
    if (this.state.apiBaseUrl !== expectedOrigin) return false;
    if (expectedUserId !== undefined && this.state.user?.id !== expectedUserId) return false;
    return true;
  }

  private clearPrivateState(extraPatch?: Partial<AppSessionState>): void {
    this.setState({
      user: null,
      library: [],
      libraryLoading: false,
      libraryError: null,
      progressConflict: null,
      refreshingConflict: false,
      sessionEpoch: this.client.getSessionEpoch(),
      ...extraPatch,
    });
  }

  private handleUnauthorized(requestEpoch: number): void {
    if (!this.client.isEpochCurrent(requestEpoch)) {
      return;
    }
    this.auth.clearSession(this.state.dataMode);
    this.clearPrivateState({ authLoading: false });
    this.onUnauthorizedNotice?.();
  }

  /**
   * Initializes session state for the active adapter:
   * - Mock mode: hydrates the demo mock account (`alice`) and loads her isolated library.
   * - Live mode: restores the same-origin browser session when available.
   */
  public async bootstrapSession(): Promise<User | null> {
    const reqEpoch = this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;

    this.setState({ authLoading: true });
    try {
      if (targetMode === 'mock') {
        mockAdapter.setActiveDemoUser();
        this.auth.setToken('mock_session_initial', 'mock');
        const me = await this.auth.getMe(reqEpoch);
        if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin)) {
          return null;
        }
        this.setState({
          user: me,
          authLoading: false,
          sessionEpoch: this.client.getSessionEpoch(),
        });
        await this.refreshLibrary(reqEpoch);
        return me;
      }

      const me = await this.auth.restoreWebSession(reqEpoch);
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin)) {
        return null;
      }
      if (!me) {
        this.clearPrivateState({ authLoading: false });
        return null;
      }
      this.setState({ user: me, authLoading: false });
      await this.refreshLibrary(reqEpoch);
      return me;
    } catch {
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin)) {
        return null;
      }
      this.clearPrivateState({ authLoading: false });
      return null;
    } finally {
      if (this.isSessionValid(reqEpoch, targetMode, targetOrigin) && this.state.authLoading) {
        this.setState({ authLoading: false });
      }
    }
  }

  /**
   * Switches between Mock and Live adapters, keeping AuthService, CatalogService,
   * LibraryService, and HealthService synchronized and clearing all private state.
   */
  public setDataMode(nextMode: DataSourceMode): boolean {
    if (nextMode === this.state.dataMode) {
      return false;
    }

    void this.auth.revokeWebSession().catch(() => {});
    this.syncAllServicesMode(nextMode);
    mockAdapter.setSimulatedFault('none');
    this.clearPrivateState({
      dataMode: nextMode,
      authLoading: nextMode === 'mock',
      sessionEpoch: this.client.getSessionEpoch(),
    });

    try {
      this.storage?.setItem(STORAGE_MODE_KEY, nextMode);
    } catch {
      // Ignore storage persistence errors
    }

    return true;
  }

  /**
   * Changes the trusted backend origin.
   * Clears authentication and private state BEFORE updating the origin.
   */
  public setApiBaseUrl(url: string): boolean {
    const normalized = normalizeBackendOrigin(url);
    if (normalized === this.state.apiBaseUrl) {
      return false;
    }

    void this.auth.revokeWebSession().catch(() => {});
    this.auth.clearAllSessions();
    this.client.setBaseUrl(normalized);
    this.clearPrivateState({
      apiBaseUrl: normalized,
      authLoading: false,
      sessionEpoch: this.client.getSessionEpoch(),
    });

    try {
      this.storage?.setItem(STORAGE_BASE_URL_KEY, normalized);
    } catch {
      // Ignore storage persistence errors
    }

    return true;
  }

  /**
   * Authenticates using username + password with full epoch protection so an abandoned
   * login from an earlier account, adapter, or origin can never mutate current session state.
   */
  public async signIn(username: string, password: string): Promise<User> {
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;

    // Advance epoch and clear prior session BEFORE starting new login
    this.auth.clearSession(targetMode);
    const loginEpoch = this.client.getSessionEpoch();
    this.clearPrivateState({ authLoading: false, sessionEpoch: loginEpoch });

    const res = await this.auth.login({ username, password }, loginEpoch);

    // WEB-16: Verify authoritative session epoch before applying login completion
    if (!this.isSessionValid(loginEpoch, targetMode, targetOrigin)) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Login completion was discarded because the session changed.',
        retryable: false,
      });
    }

    this.setState({
      user: res.user,
      authLoading: false,
      sessionEpoch: loginEpoch,
      libraryError: null,
      progressConflict: null,
    });

    void this.refreshLibrary(loginEpoch);
    return res.user;
  }

  /**
   * Registers a new account. Does NOT establish an authenticated session.
   */
  public async register(
    username: string,
    email: string,
    password: string
  ): Promise<RegisterResponse> {
    return this.auth.register({ username, email, password });
  }

  public signOut(): void {
    this.auth.logout();
    void this.auth.revokeWebSession().catch(() => {});
    this.clearPrivateState({ authLoading: false });
  }

  public async resetMockState(): Promise<void> {
    mockAdapter.reset();
    this.auth.clearSession('mock');
    const nextEpoch = this.client.getSessionEpoch();

    if (this.state.dataMode === 'mock') {
      const demo = mockAdapter.setActiveDemoUser();
      this.auth.setToken('mock_session_reset', 'mock');
      this.setState({
        user: demo,
        authLoading: false,
        sessionEpoch: nextEpoch,
        library: [],
        libraryError: null,
        progressConflict: null,
        refreshingConflict: false,
      });
      await this.refreshLibrary(nextEpoch);
    } else {
      this.setState({ sessionEpoch: nextEpoch });
    }
  }

  /**
   * Epoch-guarded personal library refresh.
   */
  public async refreshLibrary(explicitEpoch?: number): Promise<LibraryEntry[] | null> {
    const reqEpoch = explicitEpoch ?? this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;
    const targetUserId = this.state.user?.id;

    if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
      return null;
    }

    this.setState({ libraryLoading: true, libraryError: null });
    try {
      const items = await this.library.getLibrary(reqEpoch);
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
        return null;
      }
      this.setState({ library: items, libraryLoading: false, libraryError: null });
      return items;
    } catch (err) {
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
        return null;
      }
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') {
        return null;
      }
      const appErr =
        err instanceof AppError
          ? err
          : new AppError({
              code: 'UNKNOWN_ERROR',
              message: 'Unable to load personal library.',
            });
      this.setState({ libraryError: appErr, libraryLoading: false });
      return null;
    } finally {
      if (
        this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId) &&
        this.state.libraryLoading
      ) {
        this.setState({ libraryLoading: false });
      }
    }
  }

  public applyLibraryEntryUpdate(updated: LibraryEntry, expectedEpoch?: number): boolean {
    if (expectedEpoch !== undefined && !this.client.isEpochCurrent(expectedEpoch)) {
      return false;
    }
    const exists = this.state.library.some((item) => item.manga_id === updated.manga_id);
    const nextLibrary = exists
      ? this.state.library.map((item) => (item.manga_id === updated.manga_id ? updated : item))
      : [updated, ...this.state.library];
    this.setState({ library: nextLibrary });
    return true;
  }

  public removeLibraryEntryLocally(mangaId: string, expectedEpoch?: number): boolean {
    if (expectedEpoch !== undefined && !this.client.isEpochCurrent(expectedEpoch)) {
      return false;
    }
    this.setState({
      library: this.state.library.filter((item) => item.manga_id !== mangaId),
      progressConflict:
        this.state.progressConflict?.mangaId === mangaId ? null : this.state.progressConflict,
    });
    return true;
  }

  /**
   * Epoch-guarded POST /api/library mutation.
   */
  public async addLibraryEntry(
    req: AddLibraryRequest,
    metadataHint?: {
      title?: string;
      total_chapters?: number;
      cover_url?: string;
      author?: string;
    }
  ): Promise<LibraryEntry> {
    const reqEpoch = this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;
    const targetUserId = this.state.user?.id;

    try {
      const created = await this.library.addToLibrary(req, metadataHint, reqEpoch);
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Add to library result discarded because the session changed.',
          retryable: false,
        });
      }
      this.applyLibraryEntryUpdate(created, reqEpoch);
      return created;
    } catch (err) {
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Add to library error discarded because the session changed.',
          retryable: false,
        });
      }
      if (err instanceof AppError && err.code === 'DUPLICATE_LIBRARY_ENTRY') {
        await this.refreshLibrary(reqEpoch);
      }
      throw err;
    }
  }

  /**
   * Epoch-guarded PATCH /api/library/:manga_id mutation.
   */
  public async updateLibraryStatus(
    mangaId: string,
    req: UpdateLibraryRequest,
    existing?: LibraryEntry
  ): Promise<LibraryEntry> {
    const reqEpoch = this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;
    const targetUserId = this.state.user?.id;

    const merged = await this.library.updateEntry(mangaId, req, existing, reqEpoch);
    if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Status update discarded because the session changed.',
        retryable: false,
      });
    }
    this.applyLibraryEntryUpdate(merged, reqEpoch);
    return merged;
  }

  /**
   * Epoch-guarded PUT /api/library/:manga_id/progress mutation + 409 conflict capture.
   */
  public async updateLibraryProgress(
    mangaId: string,
    req: UpdateProgressRequest,
    existing?: LibraryEntry
  ): Promise<LibraryEntry> {
    const reqEpoch = this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;
    const targetUserId = this.state.user?.id;

    try {
      const merged = await this.library.updateProgress(mangaId, req, existing, reqEpoch);
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Progress update discarded because the session changed.',
          retryable: false,
        });
      }
      const nextConflict =
        this.state.progressConflict?.mangaId === mangaId ? null : this.state.progressConflict;
      const exists = this.state.library.some((item) => item.manga_id === merged.manga_id);
      const nextLibrary = exists
        ? this.state.library.map((item) => (item.manga_id === merged.manga_id ? merged : item))
        : [merged, ...this.state.library];
      this.setState({ library: nextLibrary, progressConflict: nextConflict });
      return merged;
    } catch (err) {
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Progress error discarded because the session changed.',
          retryable: false,
        });
      }
      if (err instanceof AppError && err.code === 'VERSION_CONFLICT') {
        this.setState({
          progressConflict: {
            mangaId,
            title: existing?.title || mangaId,
            attemptedChapter: req.chapter,
            error: err,
            snapshot: err.conflictSnapshot,
            authoritativeRefreshed: false,
            sessionEpoch: reqEpoch,
          },
        });
      }
      throw err;
    }
  }

  /**
   * Epoch-guarded DELETE /api/library/:manga_id mutation.
   */
  public async deleteLibraryEntry(mangaId: string): Promise<void> {
    const reqEpoch = this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;
    const targetUserId = this.state.user?.id;

    const entryId = this.state.library.find((entry) => entry.manga_id === mangaId)?.entry_id;
    await this.library.removeEntry(mangaId, reqEpoch, entryId);
    if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId)) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Deletion result discarded because the session changed.',
        retryable: false,
      });
    }
    this.removeLibraryEntryLocally(mangaId, reqEpoch);
  }

  public clearProgressConflict(): void {
    this.setState({ progressConflict: null, refreshingConflict: false });
  }

  /**
   * Step 1 of two-step 409 conflict resolution (epoch-guarded):
   * Refreshes authoritative library state before allowing an explicitly confirmed retry.
   */
  public async refreshAuthoritativeConflict(): Promise<{
    removed?: boolean;
    entry?: LibraryEntry;
  } | null> {
    const activeConflict = this.state.progressConflict;
    if (!activeConflict) return null;

    const reqEpoch = this.client.getSessionEpoch();
    const targetMode = this.state.dataMode;
    const targetOrigin = this.state.apiBaseUrl;
    const targetUserId = this.state.user?.id;

    if (activeConflict.sessionEpoch !== reqEpoch) {
      this.clearProgressConflict();
      return null;
    }

    this.setState({ refreshingConflict: true });
    try {
      const latestList = await this.refreshLibrary(reqEpoch);
      if (!this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId) || !latestList) {
        return null;
      }

      const latestEntry = latestList.find((e) => e.manga_id === activeConflict.mangaId);
      if (!latestEntry) {
        this.setState({ progressConflict: null, refreshingConflict: false });
        return { removed: true };
      }

      this.setState({
        refreshingConflict: false,
        progressConflict: {
          ...activeConflict,
          authoritativeRefreshed: true,
          refreshedEntry: latestEntry,
          snapshot: {
            manga_id: latestEntry.manga_id,
            chapter: latestEntry.chapter,
            version: latestEntry.version,
            status: latestEntry.status,
            entry_id: latestEntry.entry_id,
            updated_at: latestEntry.updated_at,
          },
        },
      });
      return { entry: latestEntry };
    } finally {
      if (
        this.isSessionValid(reqEpoch, targetMode, targetOrigin, targetUserId) &&
        this.state.refreshingConflict
      ) {
        this.setState({ refreshingConflict: false });
      }
    }
  }

  /**
   * Step 2 of two-step 409 conflict resolution (epoch-guarded):
   * Submits an explicitly confirmed retry using the refreshed authoritative version.
   */
  public async confirmConflictRetry(): Promise<LibraryEntry | null> {
    const activeConflict = this.state.progressConflict;
    if (
      !activeConflict ||
      !activeConflict.authoritativeRefreshed ||
      !activeConflict.refreshedEntry ||
      !this.client.isEpochCurrent(activeConflict.sessionEpoch)
    ) {
      return null;
    }

    const latest = activeConflict.refreshedEntry;
    return this.updateLibraryProgress(
      latest.manga_id,
      {
        chapter: activeConflict.attemptedChapter,
        expected_version: latest.version,
        expected_entry_id: latest.entry_id,
      },
      latest
    );
  }
}
