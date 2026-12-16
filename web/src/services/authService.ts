import {
  AppError,
  AuthResponse,
  DataSourceMode,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  User,
} from '../types/models';
import { APIClient, apiClient } from './apiClient';
import { mapUserDTO } from './mappers';
import { mockAdapter } from './mockAdapter';

const LEGACY_TOKEN_STORAGE_KEY = 'mangahub_auth_token';

interface RawAuthPayload {
  token?: string;
  access_token?: string;
  user?: unknown;
  expires_at?: string;
}

/**
 * AuthService with strict in-memory token storage, synchronized adapter mode,
 * epoch-guarded login completion, and separated mock/live state.
 */
export class AuthService {
  private mode: DataSourceMode = 'mock';
  private client: APIClient;
  private tokens: Record<DataSourceMode, string | null> = {
    mock: null,
    live: null,
  };

  constructor(client: APIClient = apiClient, initialMode: DataSourceMode = 'mock') {
    this.client = client;
    this.mode = initialMode;
    this.purgeLegacyPersistedToken();
  }

  private purgeLegacyPersistedToken(): void {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
      }
      if (typeof globalThis.sessionStorage !== 'undefined') {
        globalThis.sessionStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access restrictions.
    }
  }

  public getMode(): DataSourceMode {
    return this.mode;
  }

  /**
   * Synchronizes adapter mode (both during initialization and mode switches).
   * Always clears sessions when switching between mock and live adapters.
   */
  public setMode(mode: DataSourceMode): void {
    if (this.mode !== mode) {
      this.clearAllSessions();
      this.mode = mode;
    }
  }

  public getToken(mode: DataSourceMode = this.mode): string | null {
    return this.tokens[mode];
  }

  public setToken(token: string | null, mode: DataSourceMode = this.mode): void {
    this.tokens[mode] = token;
  }

  public clearSession(mode: DataSourceMode = this.mode): void {
    this.tokens[mode] = null;
    if (mode === 'mock') {
      mockAdapter.clearActiveUser();
    }
    this.client.advanceSessionEpoch();
  }

  public clearAllSessions(): void {
    this.tokens.mock = null;
    this.tokens.live = null;
    mockAdapter.clearActiveUser();
    this.client.advanceSessionEpoch();
  }

  /**
   * POST /api/auth/register
   * Payload: { username, email, password }
   * Returns created user only — does NOT store any token or start a session.
   */
  public async register(payload: RegisterRequest): Promise<RegisterResponse> {
    const body: RegisterRequest = {
      username: payload.username.trim(),
      email: payload.email.trim(),
      password: payload.password,
    };

    const capturedEpoch = this.client.getSessionEpoch();
    if (this.mode === 'mock') {
      return mockAdapter.register(body, capturedEpoch);
    }

    const raw = await this.client.request<unknown>('/api/auth/register', {
      method: 'POST',
      body,
      sessionEpoch: capturedEpoch,
    });
    return { user: mapUserDTO(raw) };
  }

  /**
   * POST /api/auth/login
   * Payload: { username, password }
   * Guards token storage with the authoritative sessionEpoch so an abandoned login
   * (e.g. after adapter switch, origin change, or logout) can never populate the active session.
   */
  public async login(payload: LoginRequest, explicitEpoch?: number): Promise<AuthResponse> {
    const body: LoginRequest = {
      username: payload.username.trim(),
      password: payload.password,
    };

    const targetMode = this.mode;
    let loginEpoch: number;
    if (explicitEpoch !== undefined) {
      loginEpoch = explicitEpoch;
      if (!this.client.isEpochCurrent(loginEpoch)) {
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Login was superseded by a newer session transition.',
          retryable: false,
        });
      }
    } else {
      // Start a fresh session epoch before signing in so any prior in-flight requests are aborted
      this.clearSession(targetMode);
      loginEpoch = this.client.getSessionEpoch();
    }

    if (targetMode === 'mock') {
      const res = await mockAdapter.login(body, loginEpoch);
      if (!this.client.isEpochCurrent(loginEpoch) || this.mode !== targetMode) {
        mockAdapter.clearActiveUser();
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Login was superseded by a newer session transition.',
          retryable: false,
        });
      }
      this.tokens.mock = res.token;
      return res;
    }

    const raw = await this.client.request<RawAuthPayload>('/api/auth/login', {
      method: 'POST',
      body,
      sessionEpoch: loginEpoch,
    });

    if (!this.client.isEpochCurrent(loginEpoch) || this.mode !== targetMode) {
      throw new AppError({
        code: 'REQUEST_ABORTED',
        message: 'Login was superseded by a newer session transition.',
        retryable: false,
      });
    }

    const token = raw.token || raw.access_token || '';
    this.tokens.live = token || null;

    let user = raw.user ? mapUserDTO(raw.user) : null;
    if (!user || !user.username) {
      // Fallback: if login returns only { token }, hydrate user profile via GET /api/me
      user = await this.getMe(loginEpoch);
      if (!this.client.isEpochCurrent(loginEpoch) || this.mode !== targetMode) {
        this.tokens.live = null;
        throw new AppError({
          code: 'REQUEST_ABORTED',
          message: 'Login profile hydration was superseded by a newer session transition.',
          retryable: false,
        });
      }
    }

    return {
      token,
      user,
      expires_at: raw.expires_at,
    };
  }

  public async getMe(explicitEpoch?: number): Promise<User> {
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();
    if (this.mode === 'mock') {
      return mockAdapter.getMe(capturedEpoch);
    }
    const raw = await this.client.request<unknown>('/api/me', {
      method: 'GET',
      requiresAuth: true,
      sessionEpoch: capturedEpoch,
    });
    return mapUserDTO(raw);
  }

  public logout(): void {
    this.clearSession(this.mode);
  }
}

export const authService = new AuthService(apiClient);
