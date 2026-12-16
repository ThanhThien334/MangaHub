import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Settings2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEFAULT_DEV_PROXY_TARGET, healthService } from '../services';
import { AppError, HealthResponse, SimulatedFaultType } from '../types/models';
import { formatRelativeTime } from '../utils/format';
import { ErrorStatePanel, SimulatedNoticeBanner } from '../components/StatePanels';

const FAULT_OPTIONS: { id: SimulatedFaultType; label: string; description: string }[] = [
  { id: 'none', label: 'Normal (No Fault)', description: 'Standard mock adapter responses' },
  { id: 'loading', label: 'Slow Loading', description: 'Adds 1.4s delay to inspect skeletons' },
  { id: 'empty', label: 'Empty Results', description: 'Returns empty catalog and library arrays' },
  { id: 'unauthorized', label: '401 Unauthorized', description: 'Simulates expired Bearer JWT session' },
  { id: 'invalid_input', label: '400 Invalid Input', description: 'Simulates validation rejection on writes' },
  { id: 'manga_not_found', label: '404 Manga Not Found', description: 'Simulates missing series on Details' },
  { id: 'duplicate_entry', label: '409 Duplicate Entry', description: 'Simulates duplicate POST /api/library' },
  { id: 'version_conflict', label: '409 Progress Conflict', description: 'Simulates nested conflict snapshot on PUT' },
  { id: 'catalog_unavailable', label: '503 Catalog Unavailable', description: 'Simulates gRPC Catalog outage behind REST' },
  { id: 'connection_failure', label: 'Connection Failure', description: 'Simulates unreachable Go REST server' },
];

const STATE_LABELS: Record<
  'connected' | 'simulated' | 'unavailable' | 'untested',
  { label: string; className: string }
> = {
  connected: {
    label: 'Connected (Live)',
    className: 'text-emerald-600 dark:text-emerald-400',
  },
  simulated: {
    label: 'Simulated',
    className: 'text-amber-600 dark:text-amber-400',
  },
  unavailable: {
    label: 'Unavailable',
    className: 'text-rose-600 dark:text-rose-400',
  },
  untested: {
    label: 'Not Tested',
    className: 'text-neutral-500 dark:text-neutral-400',
  },
};

export const ConnectionStatusScreen: React.FC = () => {
  const {
    dataMode,
    apiBaseUrl,
    sessionEpoch,
    getCurrentSessionEpoch,
    isSessionEpochCurrent,
    simulatedFault,
    setSimulatedFault,
    navigate,
  } = useApp();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<AppError | null>(null);
  const [checking, setChecking] = useState<boolean>(false);

  const runHealthProbe = useCallback(async () => {
    const capturedEpoch = getCurrentSessionEpoch();
    setChecking(true);
    setHealthError(null);
    try {
      const res = await healthService.checkHealth(capturedEpoch);
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      setHealth(res);
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      setHealth(null);
      setHealthError(
        err instanceof AppError
          ? err
          : new AppError({
              code: 'CONNECTION_FAILURE',
              message: `Failed to reach ${apiBaseUrl || 'same-origin /api proxy'}/api/health.`,
            })
      );
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setChecking(false);
      }
    }
  }, [apiBaseUrl, getCurrentSessionEpoch, isSessionEpochCurrent]);

  useEffect(() => {
    void runHealthProbe();
  }, [runHealthProbe, dataMode, sessionEpoch, simulatedFault]);

  const channels = healthService.buildChannelMatrix(
    dataMode,
    apiBaseUrl,
    health,
    healthError?.message || null
  );

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 border-b border-neutral-200 dark:border-neutral-800/90 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
            Connection Status
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Verify <span className="font-mono text-xs">GET /api/health</span> connectivity and inspect browser-to-backend transport boundaries.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Configure Target
          </button>
          <button
            type="button"
            disabled={checking}
            onClick={() => void runHealthProbe()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Probing…' : 'Check /api/health'}
          </button>
        </div>
      </section>

      {dataMode === 'mock' && (
        <SimulatedNoticeBanner
          title="Mock Adapter Active — Live Go Backend Not Yet Verified"
          description={`All health indicators below reflect simulated local responses. Switch Data Adapter Mode to Live Go REST in Settings to probe ${apiBaseUrl || `same-origin /api (Vite dev proxy -> ${DEFAULT_DEV_PROXY_TARGET})`}.`}
        />
      )}

      {healthError && (
        <ErrorStatePanel
          error={healthError}
          onRetry={() => void runHealthProbe()}
          onSecondaryAction={() => navigate('settings')}
          secondaryLabel="Open Settings"
        />
      )}

      {/* Health Probe Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-5">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Active Data Adapter</p>
          <p className="mt-1 font-display text-sm font-semibold text-neutral-950 dark:text-white">
            {dataMode === 'mock' ? 'Simulated Mock Adapter' : 'Live Go REST Backend'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400 break-all">
            {apiBaseUrl || `Same-origin /api proxy (${DEFAULT_DEV_PROXY_TARGET})`}
          </p>
        </div>

        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">GET /api/health Result</p>
          <p className="mt-1 font-display text-sm font-semibold text-neutral-950 dark:text-white">
            {checking
              ? 'Checking…'
              : health
                ? `${health.status.toUpperCase()} (${health.source})`
                : 'Unreachable'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
            {health?.latency_ms !== undefined ? `Latency ${health.latency_ms} ms` : 'No response'}
          </p>
        </div>

        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Last Verified</p>
          <p className="mt-1 font-display text-sm font-semibold text-neutral-950 dark:text-white tabular-nums">
            {health ? formatRelativeTime(health.timestamp) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            Browser never accesses SQLite, gRPC, TCP, or UDP directly.
          </p>
        </div>
      </section>

      {/* Channel Architecture Matrix */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
          Service Channel Topology
        </h2>

        <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
                <th className="px-4 py-3 font-medium">Channel</th>
                <th className="px-4 py-3 font-medium">Protocol & Boundary</th>
                <th className="px-4 py-3 font-medium">State</th>
                <th className="px-4 py-3 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {channels.map((ch) => {
                const stateMeta = STATE_LABELS[ch.state];
                return (
                  <tr key={ch.id} className="align-top">
                    <td className="px-4 py-3.5">
                      <p className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                        {ch.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {ch.endpoint}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {ch.protocol}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${stateMeta.className}`}>
                        {stateMeta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 max-w-md">
                      {ch.summary}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Developer Error State Verification Matrix (Mock Mode Only) */}
      {dataMode === 'mock' && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              Error & Empty State Verification (Mock Mode)
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Inject a simulated fault into the mock adapter, then navigate to Discovery, Details, Library, or Progress to verify each UI error state.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {FAULT_OPTIONS.map((opt) => {
              const active = simulatedFault === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSimulatedFault(opt.id)}
                  className={`flex flex-col items-start rounded-lg border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-rose-500 bg-rose-500/[0.06] text-neutral-950 dark:text-white'
                      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <span className="font-display text-xs font-semibold">{opt.label}</span>
                  <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {opt.description}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
