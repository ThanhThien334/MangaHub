import React, { useState } from 'react';
import {
  Activity,
  Bell,
  BookMarked,
  BookOpenCheck,
  Compass,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NavRoute } from '../types/models';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

const ROUTE_TITLES: Record<NavRoute, string> = {
  auth: 'Account Access',
  dashboard: 'Home Dashboard',
  discovery: 'Manga Discovery',
  'manga-details': 'Series Details',
  library: 'Personal Library',
  progress: 'Reading Progress',
  notifications: 'Chapter Notifications',
  discussions: 'Discussion Rooms',
  connection: 'Connection Status',
  settings: 'Settings',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    navigate,
    theme,
    toggleTheme,
    dataMode,
    simulatedFault,
    setSimulatedFault,
    user,
    isAuthenticated,
    signOut,
    unreadNotifications,
    toast,
    clearToast,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'discovery', label: 'Discovery', icon: Compass },
    { id: 'library', label: 'Library', icon: BookMarked },
    { id: 'progress', label: 'Progress', icon: BookOpenCheck },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    { id: 'discussions', label: 'Discussions', icon: MessageSquare },
  ];

  const systemNav: NavItem[] = [
    { id: 'connection', label: 'Connection', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleNavClick = (id: NavRoute) => {
    navigate(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarBody = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-14 items-center justify-between px-4 border-b border-neutral-200 dark:border-neutral-800/90">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="font-display text-base font-bold tracking-tight text-neutral-950 dark:text-white whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
          >
            MangaHub
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="px-3 py-4 space-y-6">
          <div className="space-y-0.5">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const isActive =
                route === item.id ||
                (item.id === 'discovery' && route === 'manga-details');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-neutral-900 text-white dark:bg-white/[0.08] dark:text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.04] hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-rose-400 dark:text-rose-400' : 'opacity-80'
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="font-mono text-xs font-medium text-rose-500 dark:text-rose-400 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-neutral-200 dark:border-neutral-800/90 pt-4 space-y-0.5">
            {systemNav.map((item) => {
              const Icon = item.icon;
              const isActive = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-neutral-900 text-white dark:bg-white/[0.08] dark:text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.04] hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-rose-400 dark:text-rose-400' : 'opacity-80'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <div className="border-t border-neutral-200 dark:border-neutral-800/90 p-3 space-y-2.5">
        <div className="px-2 py-1 text-xs text-neutral-500 dark:text-neutral-400 flex items-center justify-between">
          <span>Adapter</span>
          <button
            type="button"
            onClick={() => handleNavClick('settings')}
            className="font-mono text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            {dataMode === 'mock' ? 'Simulated Mock' : 'Live REST'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#13161D] px-2.5 py-2">
          {isAuthenticated && user ? (
            <>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  {user.display_name || user.username}
                </p>
                <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                  @{user.username}
                </p>
              </div>
              <button
                type="button"
                onClick={signOut}
                title="Sign out"
                aria-label="Sign out"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-white transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleNavClick('auth')}
              className="flex w-full items-center justify-center gap-2 py-1 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In / Register</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-[#111827] dark:bg-[#0B0D11] dark:text-[#F3F4F6]">
      {/* Desktop Compact Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-neutral-200 dark:border-neutral-800/90 bg-white dark:bg-[#0F1218] lg:block">
        {renderSidebarBody()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-64 border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0F1218] shadow-xl">
            {renderSidebarBody()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        {/* Top Bar Contract: Breadcrumb on left, focused primary utility actions on right */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800/90 bg-white/95 dark:bg-[#0B0D11]/95 px-4 sm:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 lg:hidden shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                MangaHub
              </span>
              <span className="hidden sm:inline text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                {ROUTE_TITLES[route]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => navigate('discovery')}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
              >
                Browse Catalog
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('auth')}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Active Fault Simulation Notice (only shown when developer activates a fault preview) */}
        {dataMode === 'mock' && simulatedFault !== 'none' && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 sm:px-6 py-2 text-xs flex items-center justify-between gap-3">
            <span className="text-amber-800 dark:text-amber-200">
              Error state simulation active: <strong className="font-mono">{simulatedFault}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSimulatedFault('none')}
              className="font-medium text-amber-900 dark:text-amber-100 underline underline-offset-2 whitespace-nowrap"
            >
              Clear Simulation
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Transient Action Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center justify-between gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#171B24] px-4 py-3 text-xs text-neutral-900 dark:text-neutral-100 shadow-lg"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss message"
            className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
