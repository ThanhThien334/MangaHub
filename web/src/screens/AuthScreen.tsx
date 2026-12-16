import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEFAULT_DEV_PROXY_TARGET } from '../services';
import { AppError } from '../types/models';
import { ErrorStatePanel, SimulatedNoticeBanner } from '../components/StatePanels';

export const AuthScreen: React.FC = () => {
  const { signIn, register, dataMode, apiBaseUrl, navigate, isAuthenticated, user } = useApp();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [registeredNotice, setRegisteredNotice] = useState<string | null>(null);

  const resetFeedback = () => {
    setError(null);
    setFieldErrors({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();

    const localErrors: Record<string, string> = {};
    if (username.trim().length < 3) {
      localErrors.username = 'Username must be at least 3 characters.';
    }
    if (tab === 'register' && (!email.trim() || !email.includes('@'))) {
      localErrors.email = 'Enter a valid email address.';
    }
    if (password.length < (tab === 'register' ? 8 : 6)) {
      localErrors.password =
        tab === 'register'
          ? 'Password must be at least 8 characters.'
          : 'Password must be at least 6 characters.';
    }
    if (tab === 'register' && password !== confirmPassword) {
      localErrors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setError(
        new AppError({
          code: 'INVALID_INPUT',
          status: 400,
          message: 'Please correct the highlighted fields before submitting.',
          fieldErrors: localErrors,
        })
      );
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        setRegisteredNotice(null);
        await signIn(username.trim(), password);
      } else {
        const res = await register(username.trim(), email.trim(), password);
        // Registration returns created user only; guide user to Login without auto-authenticating
        setTab('login');
        setUsername(res.user.username || username.trim());
        setPassword('');
        setConfirmPassword('');
        setEmail('');
        setRegisteredNotice(
          `Account "${res.user.username || username.trim()}" was created. Sign in with your username and password to start a session.`
        );
      }
    } catch (err) {
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') {
        return;
      }
      if (err instanceof AppError) {
        setError(err);
        if (err.fieldErrors) {
          setFieldErrors(err.fieldErrors);
        }
      } else {
        setError(
          new AppError({
            code: 'UNKNOWN_ERROR',
            message: 'Authentication request failed.',
          })
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoFill = () => {
    resetFeedback();
    setRegisteredNotice(null);
    setTab('login');
    setUsername('alice');
    setPassword('password');
  };

  const activeTargetDisplay =
    dataMode === 'mock'
      ? 'Simulated Mock Adapter (in-memory session)'
      : apiBaseUrl || `Same-origin /api proxy -> ${DEFAULT_DEV_PROXY_TARGET}`;

  return (
    <div className="mx-auto max-w-4xl py-4">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left editorial context column */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              Bearer JWT Authentication · In-Memory Session
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
              {tab === 'login' ? 'Sign in to MangaHub' : 'Create a MangaHub account'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              Sign in with your MangaHub username to manage your personal library and versioned chapter progress. Tokens are held strictly in browser memory.
            </p>
          </div>

          <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
              <div>
                <p className="font-medium text-neutral-800 dark:text-neutral-200">
                  Target REST Endpoints
                </p>
                <p className="mt-0.5 font-mono text-[11px]">
                  POST /api/auth/login · POST /api/auth/register · GET /api/me
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
              <div>
                <p className="font-medium text-neutral-800 dark:text-neutral-200">
                  Active Target
                </p>
                <p className="mt-0.5 font-mono text-[11px] break-all">
                  {activeTargetDisplay}
                </p>
              </div>
            </div>
          </div>

          {isAuthenticated && user && (
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-4 text-xs space-y-2">
              <p className="font-medium text-neutral-900 dark:text-neutral-100">
                Currently signed in as {user.username}
              </p>
              {user.email && (
                <p className="text-neutral-500 dark:text-neutral-400">{user.email}</p>
              )}
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium hover:underline"
              >
                Return to Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right form panel */}
        <div className="lg:col-span-7 space-y-4">
          {dataMode === 'mock' && (
            <SimulatedNoticeBanner
              title="Simulated Authentication Active"
              description="Requests are handled by the local MockDataAdapter using the same username-based REST contract. Switch to Live Go REST in Settings to authenticate against your Gin backend."
              action={
                <button
                  type="button"
                  onClick={handleDemoFill}
                  className="rounded-lg border border-amber-600/30 bg-white/80 dark:bg-[#171B24] px-3 py-1.5 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-white dark:hover:bg-[#222734] transition-colors whitespace-nowrap"
                >
                  Fill Demo Credentials
                </button>
              }
            />
          )}

          {registeredNotice && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-xs text-neutral-800 dark:text-neutral-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{registeredNotice}</span>
            </div>
          )}

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-6">
            <div className="mb-6 flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-[#0B0D11] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  resetFeedback();
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'login'
                    ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setRegisteredNotice(null);
                  resetFeedback();
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white dark:bg-[#1B1F2A] text-neutral-950 dark:text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="mb-5">
                <ErrorStatePanel error={error} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                >
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="alice"
                  className="mt-1.5 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
                {fieldErrors.username && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.username}
                  </p>
                )}
              </div>

              {tab === 'register' && (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alice@example.test"
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="mt-1.5 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
                {fieldErrors.password && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {tab === 'register' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  {fieldErrors.confirmPassword && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {submitting
                    ? tab === 'login'
                      ? 'Signing in…'
                      : 'Creating account…'
                    : tab === 'login'
                      ? 'Sign In'
                      : 'Register Account'}
                </button>

                <button
                  type="button"
                  onClick={() => navigate('settings')}
                  className="text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors"
                >
                  Configure Backend Target
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
