import {
  AppError,
  BackendErrorEnvelope,
  ConflictSnapshot,
  ErrorCode,
} from '../types/models';

const rawEnvBaseUrl = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || '';

/**
 * Default API base URL:
 * - Local development (`vite dev`): empty string `""` so requests use same-origin
 *   relative paths (`/api/*`), forwarded by the Vite dev proxy to `http://127.0.0.1:8080`.
 * - Production / explicit origin: set `VITE_API_BASE_URL` (e.g. `https://api.mangahub.example.com`).
 */
export const DEFAULT_API_BASE_URL = rawEnvBaseUrl.replace(/\/+$/, '');
export const DEFAULT_DEV_PROXY_TARGET =
  ((import.meta.env?.VITE_DEV_PROXY_TARGET as string | undefined)?.trim() ||
    'http://127.0.0.1:8080').replace(/\/+$/, '');

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  requiresAuth?: boolean;
  timeoutMs?: number;
  sessionEpoch?: number;
}

export type FetchLike = typeof fetch;

/**
 * Validates a configured backend base URL.
 * Empty string `""` is valid and means "same-origin relative `/api/*` (Vite dev proxy / reverse proxy)".
 * Non-empty values must be valid `http://` or `https://` origins without credentials or query strings.
 */
export function normalizeBackendOrigin(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    return '';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError({
      code: 'INVALID_INPUT',
      message: 'Backend origin must be empty (same-origin proxy) or a valid http(s) URL.',
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError({
      code: 'INVALID_INPUT',
      message: 'Backend origin must use http:// or https://.',
    });
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new AppError({
      code: 'INVALID_INPUT',
      message: 'Backend origin must not include credentials, query parameters, or fragments.',
    });
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

/**
 * Races an async response body read (`response.json()` / `response.text()`) against
 * an AbortSignal so body decoding respects timeouts and mid-flight session cancellations.
 */
function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export class APIClient {
  private baseUrl: string;
  private tokenGetter: () => string | null;
  private onUnauthorized?: (requestEpoch: number) => void;
  private fetchImpl: FetchLike;
  private sessionEpoch = 0;
  private activeControllers: Set<AbortController> = new Set();

  constructor(options?: {
    baseUrl?: string;
    tokenGetter?: () => string | null;
    onUnauthorized?: (requestEpoch: number) => void;
    fetchImpl?: FetchLike;
  }) {
    this.baseUrl =
      options?.baseUrl !== undefined
        ? normalizeBackendOrigin(options.baseUrl)
        : DEFAULT_API_BASE_URL;
    this.tokenGetter = options?.tokenGetter || (() => null);
    this.onUnauthorized = options?.onUnauthorized;
    this.fetchImpl = options?.fetchImpl || ((...args) => globalThis.fetch(...args));
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * Changes the trusted backend origin.
   * Callers must clear authentication before switching origins; this also advances
   * the session epoch and aborts all in-flight requests.
   */
  public setBaseUrl(url: string): void {
    const normalized = normalizeBackendOrigin(url);
    if (normalized !== this.baseUrl) {
      this.advanceSessionEpoch();
      this.baseUrl = normalized;
    }
  }

  public setTokenGetter(getter: () => string | null): void {
    this.tokenGetter = getter;
  }

  public setUnauthorizedHandler(handler: (requestEpoch: number) => void): void {
    this.onUnauthorized = handler;
  }

  public getSessionEpoch(): number {
    return this.sessionEpoch;
  }

  public isEpochCurrent(epoch: number): boolean {
    return epoch === this.sessionEpoch;
  }

  public getActiveRequestCount(): number {
    return this.activeControllers.size;
  }

  /**
   * Advances the session generation counter and cancels every in-flight HTTP request.
   * Ensures stale responses or stale 401 errors from prior sessions cannot mutate new state.
   */
  public advanceSessionEpoch(): number {
    this.sessionEpoch += 1;
    this.abortAllRequests();
    return this.sessionEpoch;
  }

  public abortAllRequests(): void {
    for (const controller of this.activeControllers) {
      controller.abort();
    }
    this.activeControllers.clear();
  }

  /**
   * Resolves a request path strictly against the configured trusted backend origin
   * and verifies that Bearer tokens can never be sent to an untrusted host.
   */
  private resolveTrustedUrl(path: string): { url: string; isTrustedOrigin: boolean } {
    const trimmedPath = path.trim();

    // Block protocol-relative or absolute cross-origin URLs passed directly into request()
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmedPath) || trimmedPath.startsWith('//')) {
      throw new AppError({
        code: 'INVALID_INPUT',
        message: 'API requests must use relative endpoint paths against the configured backend.',
      });
    }

    const normalizedPath = trimmedPath.startsWith('/') ? trimmedPath : `/${trimmedPath}`;
    const url = this.baseUrl ? `${this.baseUrl}${normalizedPath}` : normalizedPath;

    if (!this.baseUrl) {
      // Relative same-origin `/api/*` request (proxied by Vite in dev or reverse proxy in prod)
      return { url, isTrustedOrigin: normalizedPath.startsWith('/api') };
    }

    try {
      const configured = new URL(this.baseUrl);
      const resolved = new URL(url);
      const trusted =
        resolved.origin === configured.origin &&
        (resolved.protocol === 'http:' || resolved.protocol === 'https:');
      return { url: resolved.toString(), isTrustedOrigin: trusted };
    } catch {
      return { url, isTrustedOrigin: false };
    }
  }

  private assertEpochActive(requestEpoch: number, controller: AbortController): void {
    if (requestEpoch !== this.sessionEpoch || controller.signal.aborted) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Ignored stale response from a previous session.',
        retryable: false,
      });
    }
  }

  public async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const {
      body,
      headers: customHeaders,
      requiresAuth = false,
      timeoutMs = 10000,
      signal: externalSignal,
      sessionEpoch: explicitEpoch,
      ...rest
    } = options;

    const requestEpoch = explicitEpoch ?? this.sessionEpoch;
    const { url, isTrustedOrigin } = this.resolveTrustedUrl(path);
    const headers = new Headers(customHeaders);

    if (body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const token = this.tokenGetter();
    if (token) {
      if (!isTrustedOrigin) {
        throw new AppError({
          code: 'INVALID_INPUT',
          message: 'Refused to attach authentication credentials to an untrusted target.',
        });
      }
      headers.set('Authorization', `Bearer ${token}`);
    } else if (requiresAuth) {
      if (requestEpoch === this.sessionEpoch) {
        this.onUnauthorized?.(requestEpoch);
      }
      throw new AppError({
        code: 'UNAUTHORIZED',
        status: 401,
        message: 'Authentication required. Please sign in to access your MangaHub account.',
        retryable: false,
      });
    }

    const controller = new AbortController();
    this.activeControllers.add(controller);

    const onExternalAbort = () => controller.abort();
    let timedOut = false;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;

    try {
      if (externalSignal) {
        if (externalSignal.aborted) {
          throw new AppError({
            code: 'REQUEST_ABORTED',
            message: 'Request was cancelled.',
            retryable: false,
          });
        }
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }

      timer = globalThis.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      const response = await this.fetchImpl(url, {
        ...rest,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      // Validate epoch after response headers arrive
      this.assertEpochActive(requestEpoch, controller);

      if (response.status === 204) {
        this.assertEpochActive(requestEpoch, controller);
        return undefined as T;
      }

      // Keep AbortController registration and timeout active through body decoding
      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? ((await raceWithAbort(response.json(), controller.signal)) as unknown)
        : await raceWithAbort(response.text(), controller.signal);

      // Validate epoch again AFTER asynchronous body decoding completes
      this.assertEpochActive(requestEpoch, controller);

      if (!response.ok) {
        const mappedError = this.mapHttpError(
          response.status,
          path,
          (rest.method || 'GET').toUpperCase(),
          payload
        );
        // Re-check epoch before firing unauthorized side-effects or surfacing error
        this.assertEpochActive(requestEpoch, controller);
        if (mappedError.code === 'UNAUTHORIZED') {
          this.onUnauthorized?.(requestEpoch);
        }
        throw mappedError;
      }

      // Final epoch check immediately before returning successful data
      this.assertEpochActive(requestEpoch, controller);
      return payload as T;
    } catch (err) {
      // Reject stale errors whenever the session epoch changed while in flight
      if (requestEpoch !== this.sessionEpoch) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Ignored stale error from a previous session.',
          retryable: false,
        });
      }

      if (err instanceof AppError) {
        throw err;
      }

      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');

      if (isAbort && !timedOut) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Request was cancelled.',
          retryable: false,
        });
      }

      const targetLabel = this.baseUrl || 'same-origin /api proxy';
      throw new AppError({
        code: 'CONNECTION_FAILURE',
        message: timedOut
          ? `Request timed out while contacting ${targetLabel}. Verify the Go backend is running.`
          : `Unable to reach the MangaHub REST API via ${targetLabel}. Verify the Go backend server is running.`,
        retryable: true,
      });
    } finally {
      if (timer !== undefined) {
        globalThis.clearTimeout(timer);
      }
      this.activeControllers.delete(controller);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  public mapHttpError(
    status: number,
    path: string,
    method: string,
    payload: unknown
  ): AppError {
    const envelope: BackendErrorEnvelope =
      typeof payload === 'object' && payload !== null
        ? (payload as BackendErrorEnvelope)
        : { message: typeof payload === 'string' && payload.trim() ? payload : undefined };

    const nestedError =
      typeof envelope.error === 'object' && envelope.error !== null ? envelope.error : undefined;

    const backendCode =
      nestedError?.code ||
      envelope.code ||
      (typeof envelope.error === 'string' ? envelope.error : undefined);

    const rawMessage =
      nestedError?.message ||
      envelope.message ||
      (typeof envelope.error === 'string' ? envelope.error : undefined);

    const fieldErrors = nestedError?.fields || envelope.fields;

    const conflictSnapshot: ConflictSnapshot | undefined =
      envelope.current &&
      typeof envelope.current === 'object' &&
      typeof envelope.current.version === 'number' &&
      typeof envelope.current.chapter === 'number'
        ? {
            manga_id: String(envelope.current.manga_id || ''),
            chapter: envelope.current.chapter,
            version: envelope.current.version,
            status: envelope.current.status,
            entry_id:
              envelope.current.entry_id !== undefined && envelope.current.entry_id !== null
                ? String(envelope.current.entry_id)
                : undefined,
            updated_at: envelope.current.updated_at,
          }
        : undefined;

    let code: ErrorCode = 'UNKNOWN_ERROR';
    let message = rawMessage || `Request failed with HTTP status ${status}.`;
    let retryable = status >= 500;

    if (status === 401) {
      code = 'UNAUTHORIZED';
      message = rawMessage || 'Your session has expired or is unauthorized. Please sign in again.';
      retryable = false;
    } else if (status === 400 || status === 422) {
      code = 'INVALID_INPUT';
      message = rawMessage || 'Please review the submitted fields and try again.';
      retryable = false;
    } else if (status === 404) {
      code = 'MANGA_NOT_FOUND';
      message = rawMessage || 'The requested manga or library resource could not be found.';
      retryable = false;
    } else if (status === 409) {
      const normalizedBackendCode = (backendCode || '').toLowerCase();
      const normalizedMessage = (rawMessage || '').toLowerCase();
      const isLibraryCreate = method === 'POST' && /^\/api\/library\/?$/.test(path.split('?')[0]);
      const looksDuplicate =
        !conflictSnapshot &&
        (isLibraryCreate ||
          normalizedBackendCode.includes('duplicate') ||
          normalizedBackendCode.includes('already_exists') ||
          normalizedMessage.includes('already in library') ||
          normalizedMessage.includes('duplicate'));

      if (looksDuplicate) {
        code = 'DUPLICATE_LIBRARY_ENTRY';
        message = rawMessage || 'This manga is already in your personal library.';
        retryable = false;
      } else {
        code = 'VERSION_CONFLICT';
        message =
          rawMessage ||
          'Reading progress version does not match. Refresh authoritative progress before confirming a retry.';
        retryable = true;
      }
    } else if (
      status === 502 ||
      status === 503 ||
      status === 504 ||
      (status >= 500 && (path.includes('/manga') || path.includes('/genres')))
    ) {
      code = 'CATALOG_UNAVAILABLE';
      message =
        rawMessage ||
        'The catalog service is temporarily unavailable. Check backend gRPC catalog connectivity.';
      retryable = true;
    }

    return new AppError({
      code,
      backendCode,
      message,
      status,
      fieldErrors,
      conflictSnapshot,
      retryable,
    });
  }
}

export const apiClient = new APIClient();
