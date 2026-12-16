import React, { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEFAULT_DEV_PROXY_TARGET, normalizeBackendOrigin } from '../services';
import { AppError } from '../types/models';

export const SettingsScreen: React.FC = () => {
  const {
    theme,
    setTheme,
    density,
    setDensity,
    dataMode,
    setDataMode,
    apiBaseUrl,
    setApiBaseUrl,
    resetMockState,
    user,
    isAuthenticated,
    signOut,
    navigate,
  } = useApp();

  const [urlDraft, setUrlDraft] = useState(apiBaseUrl);
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    setUrlDraft(apiBaseUrl);
  }, [apiBaseUrl]);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    try {
      const normalized = normalizeBackendOrigin(urlDraft);
      setApiBaseUrl(normalized);
    } catch (err) {
      setUrlError(
        err instanceof AppError
          ? err.message
          : 'Enter a valid http(s) origin or leave blank for same-origin /api proxy.'
      );
    }
  };

  const handleUseSameOriginProxy = () => {
    setUrlError(null);
    setUrlDraft('');
    setApiBaseUrl('');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <section className="border-b border-neutral-200 dark:border-neutral-800/90 pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Configure appearance, Go REST backend target, and in-memory session preferences.
        </p>
      </section>

      {/* Appearance */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] divide-y divide-neutral-200 dark:divide-neutral-800">
        <div className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Theme
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Switch between the default dark workspace and optional light theme.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#0B0D11] p-1 shrink-0">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Dark
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                theme === 'light'
                  ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Light
            </button>
          </div>
        </div>

        <div className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Catalog Grid Density
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Adjust card spacing across Manga Discovery.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#0B0D11] p-1 shrink-0">
            <button
              type="button"
              onClick={() => setDensity('comfortable')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                density === 'comfortable'
                  ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Comfortable
            </button>
            <button
              type="button"
              onClick={() => setDensity('compact')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                density === 'compact'
                  ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Compact
            </button>
          </div>
        </div>
      </section>

      {/* Backend Adapter Configuration */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] divide-y divide-neutral-200 dark:divide-neutral-800">
        <div className="p-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                Data Adapter Mode
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Switching between Simulated Mock and Live Go REST immediately clears active sessions and cancels pending requests.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#0B0D11] p-1 shrink-0">
              <button
                type="button"
                onClick={() => setDataMode('mock')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  dataMode === 'mock'
                    ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Simulated Mock
              </button>
              <button
                type="button"
                onClick={() => setDataMode('live')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  dataMode === 'live'
                    ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Live Go REST
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveUrl} className="p-5 space-y-3">
          <div>
            <label
              htmlFor="api-base-url"
              className="block font-display text-sm font-semibold text-neutral-950 dark:text-white"
            >
              Trusted Backend Origin
            </label>
            <p className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              Leave blank in local development to use same-origin <span className="font-mono">/api</span> requests forwarded by Vite&apos;s dev proxy to{' '}
              <span className="font-mono">{DEFAULT_DEV_PROXY_TARGET}</span> (no wildcard CORS required). For production or direct cross-origin access, enter an explicit{' '}
              <span className="font-mono">http(s)://</span> origin. Changing the origin clears active authentication first.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="api-base-url"
              type="text"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="(blank = same-origin /api proxy)"
              className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-3.5 py-2 font-mono text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              Apply Origin
            </button>
            {apiBaseUrl && (
              <button
                type="button"
                onClick={handleUseSameOriginProxy}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
              >
                Use Dev Proxy
              </button>
            )}
          </div>

          {urlError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{urlError}</p>
          )}
        </form>

        {dataMode === 'mock' && (
          <div className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                Reset Simulated Development Data
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Restore mock library entries, reading revisions, notifications, and chat messages to initial defaults.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void resetMockState()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Mock Data
            </button>
          </div>
        )}
      </section>

      {/* Account Session */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
            Active Session
          </h2>
          {isAuthenticated && user ? (
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Signed in as{' '}
              <span className="font-medium text-neutral-900 dark:text-neutral-200">
                {user.username}
              </span>
              {user.email ? ` (${user.email})` : ''} · Bearer token held strictly in memory.
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              No active Bearer JWT session in memory.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('connection')}
            className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
          >
            Test Connection
          </button>
          {isAuthenticated ? (
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-rose-500/40 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('auth')}
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
            >
              Sign In
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
