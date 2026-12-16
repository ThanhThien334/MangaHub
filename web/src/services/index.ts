export {
  apiClient,
  APIClient,
  DEFAULT_API_BASE_URL,
  DEFAULT_DEV_PROXY_TARGET,
  normalizeBackendOrigin,
} from './apiClient';
export { authService, AuthService } from './authService';
export { catalogService, CatalogService } from './catalogService';
export { libraryService, LibraryService } from './libraryService';
export { notificationService, NotificationService } from './notificationService';
export { discussionService, DiscussionService } from './discussionService';
export { healthService, HealthService } from './healthService';
export { mockAdapter } from './mockAdapter';
export {
  AppSessionController,
  readPersistedBaseUrl,
  readPersistedDataMode,
  STORAGE_BASE_URL_KEY,
  STORAGE_MODE_KEY,
  type AppSessionControllerOptions,
  type AppSessionState,
  type ProgressConflictRecord,
  type StorageLike,
} from './sessionController';
export {
  mapCatalogMangaDTO,
  mapLibraryItemDTO,
  mapUserDTO,
  mergePartialLibraryEntry,
  sanitizeMediaUrl,
} from './mappers';
