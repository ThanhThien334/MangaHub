import {
  AppError,
  ConnectionChannelStatus,
  DataSourceMode,
  HealthResponse,
} from '../types/models';
import { APIClient, apiClient, DEFAULT_DEV_PROXY_TARGET } from './apiClient';
import { mockAdapter } from './mockAdapter';

export class HealthService {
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
        message: 'Health check was superseded by a session or adapter change.',
        retryable: false,
      });
    }
  }

  public async checkHealth(explicitEpoch?: number): Promise<HealthResponse> {
    const targetMode = this.mode;
    const capturedEpoch = explicitEpoch ?? this.client.getSessionEpoch();

    if (targetMode === 'mock') {
      const res = await mockAdapter.getHealth(capturedEpoch);
      this.assertEpoch(capturedEpoch, targetMode);
      return res;
    }

    const started = performance.now();
    const res = await this.client.request<Partial<HealthResponse>>('/api/health', {
      method: 'GET',
      timeoutMs: 5000,
      sessionEpoch: capturedEpoch,
    });
    this.assertEpoch(capturedEpoch, targetMode);
    const latency = Math.max(1, Math.round(performance.now() - started));

    return {
      status: res.status || 'ok',
      service: res.service || 'mangahub-go-api',
      version: res.version,
      timestamp: res.timestamp || new Date().toISOString(),
      source: 'live',
      latency_ms: latency,
      dependencies: res.dependencies,
    };
  }

  public buildChannelMatrix(
    mode: DataSourceMode,
    baseUrl: string,
    health: HealthResponse | null,
    healthError: string | null
  ): ConnectionChannelStatus[] {
    const endpointPrefix = baseUrl || '(same-origin /api proxy)';
    const restState: ConnectionChannelStatus['state'] =
      mode === 'mock'
        ? 'simulated'
        : healthError
          ? 'unavailable'
          : health
            ? 'connected'
            : 'untested';

    const catalogState: ConnectionChannelStatus['state'] =
      mode === 'mock'
        ? 'simulated'
        : health?.dependencies?.grpc_catalog === 'ok'
          ? 'connected'
          : health?.dependencies?.grpc_catalog === 'unavailable'
            ? 'unavailable'
            : 'untested';

    return [
      {
        id: 'rest-api',
        name: 'REST API Gateway',
        protocol: 'HTTP/1.1 · JSON · Bearer JWT (in-memory)',
        access_boundary: 'browser_http',
        state: restState,
        endpoint: baseUrl
          ? `${baseUrl}/api/health`
          : `/api/health -> Vite dev proxy (${DEFAULT_DEV_PROXY_TARGET})`,
        summary:
          mode === 'mock'
            ? 'Running against local MockDataAdapter. Switch to Live Go REST in Settings to probe the real Gin server.'
            : healthError
              ? healthError
              : health
                ? `Live GET /api/health responded (${health.status}).`
                : 'Not yet verified against live backend.',
        last_checked_at: health?.timestamp,
        latency_ms: health?.latency_ms,
      },
      {
        id: 'grpc-catalog',
        name: 'Catalog Service (Proxied)',
        protocol: 'Backend-only gRPC (via REST /api/manga?q=...)',
        access_boundary: 'backend_internal',
        state: catalogState,
        endpoint: `${endpointPrefix}/api/manga?q=...`,
        summary:
          'Browser queries catalog strictly over Go REST endpoints with a nonblank search query; direct browser gRPC connections are never opened.',
        last_checked_at: health?.timestamp,
      },
      {
        id: 'tcp-progress',
        name: 'Reading Progress Sync',
        protocol: 'REST PUT + Server-Side TCP Sync',
        access_boundary: 'backend_internal',
        state: mode === 'mock' ? 'simulated' : restState,
        endpoint: `${endpointPrefix}/api/library/:manga_id/progress`,
        summary:
          'Browser submits versioned `{ chapter, expected_version }` updates over HTTP PUT; Go backend coordinates downstream TCP synchronization.',
      },
      {
        id: 'udp-notifications',
        name: 'Chapter Notifications',
        protocol: 'Simulated Preview (Backend UDP)',
        access_boundary: 'simulated_preview',
        state: 'simulated',
        endpoint: 'Local simulated adapter (no browser UDP socket)',
        summary:
          'Chapter alerts are simulated locally. Browsers do not access raw UDP sockets; awaiting backend browser-compatible notification transport.',
      },
      {
        id: 'ws-discussions',
        name: 'Discussion Rooms',
        protocol: 'Simulated Preview (Future WebSocket)',
        access_boundary: 'simulated_preview',
        state: 'simulated',
        endpoint: 'Local simulated adapter (WS contract deferred)',
        summary:
          'Discussion rooms use simulated local messages. Live WebSocket framing will be wired once backend contracts finalize.',
      },
    ];
  }
}

export const healthService = new HealthService(apiClient);
