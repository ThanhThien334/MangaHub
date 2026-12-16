import { describe, expect, it, vi } from 'vitest';
import { APIClient, normalizeBackendOrigin } from '../services/apiClient';
import { AuthService } from '../services/authService';
import { AppError } from '../types/models';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Session Security, Origin Isolation & Stale Response Protection', () => {
  it('separates mock and live tokens in memory and clears both when switching adapters', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        token: 'live-secret-jwt',
        user: { id: 'u-live', username: 'alice' },
      })
    );

    const client = new APIClient({ baseUrl: '', fetchImpl: fetchMock });
    const auth = new AuthService(client);

    auth.setToken('mock-token-1', 'mock');
    expect(auth.getToken('mock')).toBe('mock-token-1');
    expect(auth.getToken('live')).toBeNull();

    // Switching adapter clears all sessions and bumps sessionEpoch
    const epochBefore = client.getSessionEpoch();
    auth.setMode('live');
    expect(client.getSessionEpoch()).toBeGreaterThan(epochBefore);
    expect(auth.getToken('mock')).toBeNull();
    expect(auth.getToken('live')).toBeNull();

    await auth.login({ username: 'alice', password: 'password' });
    expect(auth.getToken('live')).toBe('live-secret-jwt');
    expect(auth.getToken('mock')).toBeNull();

    // Switching back to mock clears the live token completely
    auth.setMode('mock');
    expect(auth.getToken('live')).toBeNull();
    expect(auth.getToken('mock')).toBeNull();
  });

  it('clears sessions and aborts in-flight requests when changing backend origin', async () => {
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const client = new APIClient({
      baseUrl: 'http://127.0.0.1:8080',
      fetchImpl: fetchMock,
    });
    const auth = new AuthService(client);
    auth.setMode('live');
    auth.setToken('token-for-old-origin', 'live');
    client.setTokenGetter(() => auth.getToken('live'));

    const pendingReq = client.request('/api/library', { requiresAuth: true });

    // Clear auth BEFORE changing origin, matching AppContext.setApiBaseUrl order
    auth.clearAllSessions();
    client.setBaseUrl('https://api.mangahub.example.com');

    expect(auth.getToken('live')).toBeNull();
    expect(capturedSignal?.aborted).toBe(true);
    await expect(pendingReq).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(client.getBaseUrl()).toBe('https://api.mangahub.example.com');
  });

  it('attaches Bearer token only to configured trusted backend and blocks absolute/protocol-relative paths', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ status: 'ok' }));
    const client = new APIClient({
      baseUrl: 'http://127.0.0.1:8080',
      tokenGetter: () => 'trusted-bearer-token',
      fetchImpl: fetchMock,
    });

    // Valid relative path attaches Bearer header
    await client.request('/api/me', { requiresAuth: true });
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(headers.get('Authorization')).toBe('Bearer trusted-bearer-token');

    // Cross-origin absolute URL or protocol-relative URL must be rejected before fetch
    await expect(
      client.request('https://evil.example.com/api/me', { requiresAuth: true })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      client.request('//evil.example.com/api/me', { requiresAuth: true })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('prevents a stale 401 from an earlier session from invalidating a newer session', async () => {
    let resolveOldRequest!: (res: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          resolveOldRequest = resolve;
        })
    );

    const onUnauthorized = vi.fn();
    const client = new APIClient({
      baseUrl: '',
      tokenGetter: () => 'active-token',
      onUnauthorized,
      fetchImpl: fetchMock,
    });

    // Dispatch request during epoch 0
    const staleRequest = client.request('/api/library', { requiresAuth: true });

    // User logs out and logs in as a new account -> advances epoch to 1
    client.advanceSessionEpoch();
    expect(client.getSessionEpoch()).toBe(1);

    // Suppose the stale request resolves late with HTTP 401
    resolveOldRequest(
      jsonResponse(
        { error: { code: 'unauthorized', message: 'expired token' } },
        401
      )
    );

    await expect(staleRequest).rejects.toBeInstanceOf(AppError);
    await expect(staleRequest).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });

    // The unauthorized handler MUST NOT fire for the newer session
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('validates backend origin normalization rules', () => {
    expect(normalizeBackendOrigin('')).toBe('');
    expect(normalizeBackendOrigin('   ')).toBe('');
    expect(normalizeBackendOrigin('http://127.0.0.1:8080/')).toBe('http://127.0.0.1:8080');
    expect(normalizeBackendOrigin('https://api.mangahub.example.com///')).toBe(
      'https://api.mangahub.example.com'
    );

    expect(() => normalizeBackendOrigin('javascript:alert(1)')).toThrow(AppError);
    expect(() => normalizeBackendOrigin('http://user:pass@127.0.0.1:8080')).toThrow(AppError);
    expect(() => normalizeBackendOrigin('not-a-url')).toThrow(AppError);
  });
});
