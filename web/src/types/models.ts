export type ReadingStatus = 'plan_to_read' | 'reading' | 'completed' | 'dropped';

export type DataSourceMode = 'mock' | 'live';

export type ThemeMode = 'dark' | 'light';

export type DensityMode = 'comfortable' | 'compact';

export type NavRoute =
  | 'auth'
  | 'dashboard'
  | 'discovery'
  | 'manga-details'
  | 'library'
  | 'progress'
  | 'notifications'
  | 'discussions'
  | 'connection'
  | 'settings';

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'INVALID_INPUT'
  | 'MANGA_NOT_FOUND'
  | 'DUPLICATE_LIBRARY_ENTRY'
  | 'VERSION_CONFLICT'
  | 'CATALOG_UNAVAILABLE'
  | 'CONNECTION_FAILURE'
  | 'REQUEST_ABORTED'
  | 'UNKNOWN_ERROR';

/**
 * Authoritative server snapshot returned in HTTP 409 progress conflict responses.
 * Prepared for optional `entry_id` (MH-004B) without assuming it is live-verified.
 */
export interface ConflictSnapshot {
  manga_id: string;
  chapter: number;
  version: number;
  status?: ReadingStatus;
  entry_id?: string;
  updated_at?: string;
}

/**
 * Actual Go/Gin backend error envelope:
 * {
 *   "error": { "code": "conflict", "message": "reading progress version does not match" },
 *   "current": { "manga_id": "manga-001", "chapter": 12, "version": 2 }
 * }
 */
export interface BackendErrorEnvelope {
  error?:
    | {
        code?: string;
        message?: string;
        fields?: Record<string, string>;
      }
    | string;
  message?: string;
  code?: string;
  fields?: Record<string, string>;
  current?: {
    manga_id?: string;
    chapter?: number;
    version?: number;
    status?: ReadingStatus;
    entry_id?: string;
    updated_at?: string;
  };
}

export interface AppErrorDetails {
  code: ErrorCode;
  backendCode?: string;
  message: string;
  status?: number;
  fieldErrors?: Record<string, string>;
  conflictSnapshot?: ConflictSnapshot;
  retryable?: boolean;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly backendCode?: string;
  public readonly status?: number;
  public readonly fieldErrors?: Record<string, string>;
  public readonly conflictSnapshot?: ConflictSnapshot;
  public readonly retryable: boolean;

  constructor(details: AppErrorDetails) {
    super(details.message);
    this.name = 'AppError';
    this.code = details.code;
    this.backendCode = details.backendCode;
    this.status = details.status;
    this.fieldErrors = details.fieldErrors;
    this.conflictSnapshot = details.conflictSnapshot;
    this.retryable = details.retryable ?? false;
  }
}

export interface User {
  id: string;
  username: string;
  email?: string;
  display_name?: string;
  created_at?: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  expires_at?: string;
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
}

/**
 * Registration returns the created user record only; it does NOT establish an
 * authenticated session automatically.
 */
export interface RegisterResponse {
  user: User;
}

export interface CoverArtworkFallback {
  palette: [string, string];
  accent: string;
  pattern: 'grid' | 'lines' | 'arcs' | 'blocks' | 'radial' | 'steps';
  issueLabel: string;
  kanjiMark: string;
}

/**
 * Exact backend Catalog DTO shape from Go/Gin REST API.
 */
export interface CatalogMangaDTO {
  id: string;
  title: string;
  author: string;
  description?: string;
  genres?: string[];
  status?: string;
  total_chapters?: number;
  cover_url?: string;
}

/**
 * Frontend Manga view model mapped explicitly from CatalogMangaDTO.
 * Never requires mock-only metadata (rating, year, recent chapters).
 */
export interface Manga {
  id: string;
  title: string;
  author: string;
  description: string;
  genres: string[];
  status: 'ongoing' | 'completed' | 'hiatus' | string;
  total_chapters: number;
  cover_url?: string;
  cover_fallback?: CoverArtworkFallback;
}

export interface MangaQueryParams {
  q: string;
  genre?: string;
  limit?: number;
  offset?: number;
}

export interface MangaListResponse {
  items: Manga[];
  total: number;
  limit: number;
  offset: number;
}

export interface Genre {
  id: string;
  name: string;
  slug: string;
  count?: number;
}

/**
 * Exact backend Library item DTO shape from GET /api/library.
 * Flat structure (no nested `manga` object assumed).
 * Includes optional `entry_id` prepared for MH-004B (not yet live-verified).
 */
export interface LibraryItemDTO {
  manga_id: string;
  title?: string;
  status: ReadingStatus;
  chapter: number;
  total_chapters?: number;
  version: number;
  added_at?: string;
  updated_at?: string;
  entry_id?: string;
}

/**
 * Partial record returned by PATCH /api/library/:manga_id or
 * PUT /api/library/:manga_id/progress.
 */
export interface PartialLibraryUpdateDTO {
  manga_id?: string;
  title?: string;
  status?: ReadingStatus;
  chapter?: number;
  total_chapters?: number;
  version?: number;
  added_at?: string;
  updated_at?: string;
  entry_id?: string;
}

/**
 * Frontend LibraryEntry view model.
 * Self-contained flat fields; never assumes a nested `manga` object exists.
 */
export interface LibraryEntry {
  manga_id: string;
  title: string;
  status: ReadingStatus;
  chapter: number;
  total_chapters?: number;
  version: number;
  added_at?: string;
  updated_at?: string;
  /** Prepared for MH-004B entry identity tracking; optional until backend contract finalizes. */
  entry_id?: string;
  /** Optional client-side visual enrichment when catalog cover was also loaded. */
  cover_url?: string;
  cover_fallback?: CoverArtworkFallback;
  author?: string;
}

export interface AddLibraryRequest {
  manga_id: string;
  status: ReadingStatus;
  chapter?: number;
}

export interface UpdateLibraryRequest {
  status: ReadingStatus;
}

/**
 * Progress update payload for PUT /api/library/:manga_id/progress.
 * Uses `chapter` (not `current_chapter`) and `expected_version`.
 * `expected_entry_id` is architecturally prepared for MH-004B and only sent when provided.
 */
export interface UpdateProgressRequest {
  chapter: number;
  expected_version: number;
  expected_entry_id?: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'unavailable';
  service?: string;
  version?: string;
  timestamp: string;
  source: 'live' | 'simulated';
  latency_ms?: number;
  dependencies?: {
    sqlite?: 'ok' | 'error' | 'unknown';
    grpc_catalog?: 'ok' | 'unavailable' | 'unknown';
  };
}

export interface NotificationItem {
  id: string;
  manga_id: string;
  manga_title: string;
  chapter_number: number;
  chapter_title: string;
  received_at: string;
  read: boolean;
  source: 'simulated';
  transport_label: string;
}

export interface DiscussionRoom {
  id: string;
  manga_id?: string;
  name: string;
  topic: string;
  active_readers: number;
  last_activity_at: string;
  spoiler_policy: 'no_spoilers' | 'latest_chapter' | 'open';
  source: 'simulated';
}

export interface DiscussionMessage {
  id: string;
  room_id: string;
  author_id: string;
  author_name: string;
  content: string;
  created_at: string;
  is_spoiler?: boolean;
  chapter_ref?: number;
  source: 'simulated';
}

export interface ConnectionChannelStatus {
  id: string;
  name: string;
  protocol: string;
  access_boundary: 'browser_http' | 'backend_internal' | 'simulated_preview';
  state: 'connected' | 'simulated' | 'unavailable' | 'untested';
  endpoint: string;
  summary: string;
  last_checked_at?: string;
  latency_ms?: number;
}

export type SimulatedFaultType =
  | 'none'
  | 'loading'
  | 'empty'
  | 'unauthorized'
  | 'invalid_input'
  | 'manga_not_found'
  | 'duplicate_entry'
  | 'version_conflict'
  | 'catalog_unavailable'
  | 'connection_failure';
