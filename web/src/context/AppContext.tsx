import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  apiClient,
  AppSessionController,
  AppSessionState,
  authService,
  catalogService,
  healthService,
  libraryService,
  mockAdapter,
  notificationService,
  ProgressConflictRecord,
} from '../services';
import {
  AddLibraryRequest,
  AppError,
  DataSourceMode,
  DensityMode,
  LibraryEntry,
  NavRoute,
  RegisterResponse,
  SimulatedFaultType,
  ThemeMode,
  UpdateLibraryRequest,
  UpdateProgressRequest,
  User,
} from '../types/models';

const STORAGE_THEME = 'mangahub_theme';
const STORAGE_DENSITY = 'mangahub_density';

interface ToastNotice {
  id: string;
  tone: 'neutral' | 'success' | 'warning' | 'error';
  message: string;
}

interface NavigateOptions {
  mangaId?: string;
  roomId?: string;
  searchQuery?: string;
}

interface AppContextValue {
  // Navigation
  route: NavRoute;
  selectedMangaId: string | null;
  selectedRoomId: string | null;
  pendingDiscoveryQuery: string;
  consumePendingDiscoveryQuery: () => void;
  navigate: (route: NavRoute, options?: NavigateOptions) => void;

  // Appearance & Preferences
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;

  // Data Source & API Config
  dataMode: DataSourceMode;
  setDataMode: (mode: DataSourceMode) => void;
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => void;
  simulatedFault: SimulatedFaultType;
  setSimulatedFault: (fault: SimulatedFaultType) => void;
  resetMockState: () => Promise<void>;

  // Auth Session (in-memory only, strictly separated between mock and live)
  user: User | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  sessionEpoch: number;
  getCurrentSessionEpoch: () => number;
  isSessionEpochCurrent: (epoch: number) => boolean;
  signIn: (username: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<RegisterResponse>;
  signOut: () => void;

  // Library & Conflict shared state (all mutations epoch-guarded)
  library: LibraryEntry[];
  libraryLoading: boolean;
  libraryError: AppError | null;
  refreshLibrary: () => Promise<LibraryEntry[] | null>;
  addLibraryEntry: (
    req: AddLibraryRequest,
    metadataHint?: {
      title?: string;
      total_chapters?: number;
      cover_url?: string;
      author?: string;
    }
  ) => Promise<LibraryEntry>;
  updateLibraryStatus: (
    mangaId: string,
    req: UpdateLibraryRequest,
    existing?: LibraryEntry
  ) => Promise<LibraryEntry>;
  updateLibraryProgress: (
    mangaId: string,
    req: UpdateProgressRequest,
    existing?: LibraryEntry
  ) => Promise<LibraryEntry>;
  deleteLibraryEntry: (mangaId: string) => Promise<void>;
  progressConflict: ProgressConflictRecord | null;
  refreshingConflict: boolean;
  refreshAuthoritativeConflict: () => Promise<{
    removed?: boolean;
    entry?: LibraryEntry;
  } | null>;
  confirmConflictRetry: () => Promise<LibraryEntry | null>;
  clearProgressConflict: () => void;
  applyLibraryEntryUpdate: (entry: LibraryEntry, expectedEpoch?: number) => void;
  removeLibraryEntryLocally: (mangaId: string, expectedEpoch?: number) => void;
  getLibraryEntry: (mangaId: string) => LibraryEntry | undefined;

  // Notifications badge count
  unreadNotifications: number;
  refreshUnreadCount: () => Promise<void>;

  // Feedback toast
  toast: ToastNotice | null;
  showToast: (message: string, tone?: ToastNotice['tone']) => void;
  clearToast: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_THEME);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage read error
  }
  return 'dark';
}

function readInitialDensity(): DensityMode {
  try {
    const saved = localStorage.getItem(STORAGE_DENSITY);
    if (saved === 'compact' || saved === 'comfortable') return saved;
  } catch {
    // Ignore storage read error
  }
  return 'comfortable';
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [selectedMangaId, setSelectedMangaId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>('room-general');
  const [pendingDiscoveryQuery, setPendingDiscoveryQuery] = useState<string>('');

  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [density, setDensityState] = useState<DensityMode>(readInitialDensity);
  const [simulatedFault, setSimulatedFaultState] = useState<SimulatedFaultType>('none');

  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'neutral') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToast({ id, tone, message });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 4200);
    },
    []
  );

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // WEB-14: Initialize AppSessionController synchronously on first render so
  // AuthService, CatalogService, LibraryService, and HealthService always share
  // the exact persisted/configured adapter mode before any user action or effect runs.
  const controllerRef = useRef<AppSessionController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new AppSessionController({
      client: apiClient,
      auth: authService,
      catalog: catalogService,
      library: libraryService,
      health: healthService,
      onUnauthorizedNotice: () => {
        showToastRef.current('Session expired or unauthorized. Please sign in.', 'warning');
      },
    });
  }
  const controller = controllerRef.current;

  const [sessionState, setSessionState] = useState<AppSessionState>(() => controller.getState());

  // Subscribe React state to authoritative controller mutations
  useEffect(() => {
    setSessionState(controller.getState());
    return controller.subscribe((nextState) => {
      setSessionState(nextState);
    });
  }, [controller]);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const clearToast = useCallback(() => setToast(null), []);

  const refreshUnreadCount = useCallback(async () => {
    const capturedEpoch = controller.getCurrentSessionEpoch();
    try {
      const list = await notificationService.listNotifications();
      if (!controller.isSessionEpochCurrent(capturedEpoch)) return;
      setUnreadNotifications(list.filter((n) => !n.read).length);
    } catch {
      // Keep prior count if simulated fault active
    }
  }, [controller]);

  // Bootstrap mock demo session (or signed-out live state) whenever adapter mode initializes or changes
  useEffect(() => {
    void controller.bootstrapSession();
    void refreshUnreadCount();
  }, [controller, sessionState.dataMode, refreshUnreadCount]);

  const navigate = useCallback((nextRoute: NavRoute, options?: NavigateOptions) => {
    if (options?.mangaId !== undefined) {
      setSelectedMangaId(options.mangaId);
    }
    if (options?.roomId !== undefined) {
      setSelectedRoomId(options.roomId);
    }
    if (options?.searchQuery !== undefined) {
      setPendingDiscoveryQuery(options.searchQuery);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const consumePendingDiscoveryQuery = useCallback(() => {
    setPendingDiscoveryQuery('');
  }, []);

  const setTheme = useCallback((next: ThemeMode) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    []
  );

  const setDensity = useCallback((next: DensityMode) => {
    setDensityState(next);
    try {
      localStorage.setItem(STORAGE_DENSITY, next);
    } catch {
      // Ignore storage error
    }
  }, []);

  const setDataMode = useCallback(
    (next: DataSourceMode) => {
      const changed = controller.setDataMode(next);
      if (!changed) return;
      setSimulatedFaultState('none');
      showToast(
        next === 'mock'
          ? 'Switched to Simulated Mock Adapter. Previous session cleared.'
          : 'Switched to Live Go Backend REST. Sign in to authenticate.',
        'neutral'
      );
    },
    [controller, showToast]
  );

  const setApiBaseUrl = useCallback(
    (url: string) => {
      const changed = controller.setApiBaseUrl(url);
      if (!changed) return;
      const activeOrigin = controller.getState().apiBaseUrl;
      showToast(
        activeOrigin
          ? `Backend origin set to ${activeOrigin}. Session cleared.`
          : 'Switched to same-origin /api proxy. Session cleared.',
        'success'
      );
    },
    [controller, showToast]
  );

  const setSimulatedFault = useCallback(
    (fault: SimulatedFaultType) => {
      mockAdapter.setSimulatedFault(fault);
      setSimulatedFaultState(fault);
      if (fault === 'none') {
        showToast('Error state simulation cleared.', 'success');
      } else {
        showToast(
          `Simulating "${fault.replace(/_/g, ' ')}" state across mock services.`,
          'warning'
        );
      }
    },
    [showToast]
  );

  const resetMockState = useCallback(async () => {
    setSimulatedFaultState('none');
    await controller.resetMockState();
    await refreshUnreadCount();
    showToast('Mock library, notifications, and rooms restored to defaults.', 'success');
  }, [controller, refreshUnreadCount, showToast]);

  const getCurrentSessionEpoch = useCallback(
    () => controller.getCurrentSessionEpoch(),
    [controller]
  );

  const isSessionEpochCurrent = useCallback(
    (epoch: number) => controller.isSessionEpochCurrent(epoch),
    [controller]
  );

  const signIn = useCallback(
    async (username: string, password: string) => {
      const signedInUser = await controller.signIn(username, password);
      showToast(`Signed in as ${signedInUser.username}.`, 'success');
      setRoute('dashboard');
    },
    [controller, showToast]
  );

  const register = useCallback(
    async (username: string, email: string, password: string): Promise<RegisterResponse> => {
      const res = await controller.register(username, email, password);
      showToast(`Account "${res.user.username}" created. Sign in to continue.`, 'success');
      return res;
    },
    [controller, showToast]
  );

  const signOut = useCallback(() => {
    controller.signOut();
    showToast('Signed out of MangaHub.', 'neutral');
    setRoute('auth');
  }, [controller, showToast]);

  const refreshLibrary = useCallback(
    () => controller.refreshLibrary(),
    [controller]
  );

  const addLibraryEntry = useCallback(
    (
      req: AddLibraryRequest,
      metadataHint?: {
        title?: string;
        total_chapters?: number;
        cover_url?: string;
        author?: string;
      }
    ) => controller.addLibraryEntry(req, metadataHint),
    [controller]
  );

  const updateLibraryStatus = useCallback(
    (mangaId: string, req: UpdateLibraryRequest, existing?: LibraryEntry) =>
      controller.updateLibraryStatus(mangaId, req, existing),
    [controller]
  );

  const updateLibraryProgress = useCallback(
    (mangaId: string, req: UpdateProgressRequest, existing?: LibraryEntry) =>
      controller.updateLibraryProgress(mangaId, req, existing),
    [controller]
  );

  const deleteLibraryEntry = useCallback(
    (mangaId: string) => controller.deleteLibraryEntry(mangaId),
    [controller]
  );

  const refreshAuthoritativeConflict = useCallback(
    () => controller.refreshAuthoritativeConflict(),
    [controller]
  );

  const confirmConflictRetry = useCallback(
    () => controller.confirmConflictRetry(),
    [controller]
  );

  const clearProgressConflict = useCallback(
    () => controller.clearProgressConflict(),
    [controller]
  );

  const applyLibraryEntryUpdate = useCallback(
    (entry: LibraryEntry, expectedEpoch?: number) => {
      controller.applyLibraryEntryUpdate(entry, expectedEpoch);
    },
    [controller]
  );

  const removeLibraryEntryLocally = useCallback(
    (mangaId: string, expectedEpoch?: number) => {
      controller.removeLibraryEntryLocally(mangaId, expectedEpoch);
    },
    [controller]
  );

  const getLibraryEntry = useCallback(
    (mangaId: string) => sessionState.library.find((entry) => entry.manga_id === mangaId),
    [sessionState.library]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      route,
      selectedMangaId,
      selectedRoomId,
      pendingDiscoveryQuery,
      consumePendingDiscoveryQuery,
      navigate,
      theme,
      setTheme,
      toggleTheme,
      density,
      setDensity,
      dataMode: sessionState.dataMode,
      setDataMode,
      apiBaseUrl: sessionState.apiBaseUrl,
      setApiBaseUrl,
      simulatedFault,
      setSimulatedFault,
      resetMockState,
      user: sessionState.user,
      isAuthenticated: Boolean(sessionState.user),
      authLoading: sessionState.authLoading,
      sessionEpoch: sessionState.sessionEpoch,
      getCurrentSessionEpoch,
      isSessionEpochCurrent,
      signIn,
      register,
      signOut,
      library: sessionState.library,
      libraryLoading: sessionState.libraryLoading,
      libraryError: sessionState.libraryError,
      refreshLibrary,
      addLibraryEntry,
      updateLibraryStatus,
      updateLibraryProgress,
      deleteLibraryEntry,
      progressConflict: sessionState.progressConflict,
      refreshingConflict: sessionState.refreshingConflict,
      refreshAuthoritativeConflict,
      confirmConflictRetry,
      clearProgressConflict,
      applyLibraryEntryUpdate,
      removeLibraryEntryLocally,
      getLibraryEntry,
      unreadNotifications,
      refreshUnreadCount,
      toast,
      showToast,
      clearToast,
    }),
    [
      route,
      selectedMangaId,
      selectedRoomId,
      pendingDiscoveryQuery,
      consumePendingDiscoveryQuery,
      navigate,
      theme,
      setTheme,
      toggleTheme,
      density,
      setDensity,
      sessionState,
      setDataMode,
      setApiBaseUrl,
      simulatedFault,
      setSimulatedFault,
      resetMockState,
      getCurrentSessionEpoch,
      isSessionEpochCurrent,
      signIn,
      register,
      signOut,
      refreshLibrary,
      addLibraryEntry,
      updateLibraryStatus,
      updateLibraryProgress,
      deleteLibraryEntry,
      refreshAuthoritativeConflict,
      confirmConflictRetry,
      clearProgressConflict,
      applyLibraryEntryUpdate,
      removeLibraryEntryLocally,
      getLibraryEntry,
      unreadNotifications,
      refreshUnreadCount,
      toast,
      showToast,
      clearToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
