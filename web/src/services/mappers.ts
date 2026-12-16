import {
  CatalogMangaDTO,
  CoverArtworkFallback,
  LibraryEntry,
  LibraryItemDTO,
  Manga,
  PartialLibraryUpdateDTO,
  ReadingStatus,
  User,
} from '../types/models';

const VALID_STATUSES: ReadonlySet<string> = new Set([
  'plan_to_read',
  'reading',
  'completed',
  'dropped',
]);

/**
 * Validates image URLs so only safe relative paths or http(s) URLs render in <img>.
 * Blocks javascript: and data: URI schemes from untrusted backend payloads.
 */
export function sanitizeMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function normalizeStatus(status?: string): ReadingStatus {
  if (status && VALID_STATUSES.has(status)) {
    return status as ReadingStatus;
  }
  return 'plan_to_read';
}

/**
 * Explicit backend CatalogMangaDTO -> frontend Manga view model mapper.
 * Maps `description` accurately and never assumes optional mock-only fields exist.
 */
export function mapCatalogMangaDTO(
  dto: CatalogMangaDTO,
  coverFallback?: CoverArtworkFallback
): Manga {
  return {
    id: String(dto.id),
    title: String(dto.title || 'Untitled Series'),
    author: String(dto.author || 'Unknown Author'),
    description: typeof dto.description === 'string' ? dto.description : '',
    genres: Array.isArray(dto.genres)
      ? dto.genres.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
      : [],
    status: typeof dto.status === 'string' && dto.status.trim() ? dto.status : 'ongoing',
    total_chapters:
      typeof dto.total_chapters === 'number' && Number.isFinite(dto.total_chapters) && dto.total_chapters >= 0
        ? Math.floor(dto.total_chapters)
        : 0,
    cover_url: sanitizeMediaUrl(dto.cover_url),
    cover_fallback: coverFallback,
  };
}

/**
 * Explicit backend LibraryItemDTO -> frontend LibraryEntry view model mapper.
 * Does NOT assume a nested `manga` object exists in backend responses.
 */
export function mapLibraryItemDTO(
  dto: LibraryItemDTO,
  enrichment?: {
    cover_url?: string;
    cover_fallback?: CoverArtworkFallback;
    author?: string;
    title?: string;
    total_chapters?: number;
  }
): LibraryEntry {
  const totalChapters =
    typeof dto.total_chapters === 'number' && Number.isFinite(dto.total_chapters)
      ? dto.total_chapters
      : enrichment?.total_chapters;

  return {
    manga_id: String(dto.manga_id),
    title: dto.title?.trim() || enrichment?.title || String(dto.manga_id),
    status: normalizeStatus(dto.status),
    chapter:
      typeof dto.chapter === 'number' && Number.isFinite(dto.chapter) && dto.chapter >= 0
        ? Math.floor(dto.chapter)
        : 0,
    total_chapters: totalChapters,
    version:
      typeof dto.version === 'number' && Number.isFinite(dto.version) && dto.version >= 0
        ? Math.floor(dto.version)
        : 1,
    added_at: dto.added_at,
    updated_at: dto.updated_at,
    entry_id: dto.entry_id !== undefined && dto.entry_id !== null ? String(dto.entry_id) : undefined,
    cover_url: sanitizeMediaUrl(enrichment?.cover_url),
    cover_fallback: enrichment?.cover_fallback,
    author: enrichment?.author,
  };
}

/**
 * Merges a partial PATCH /api/library/:manga_id or PUT /api/library/:manga_id/progress
 * response into an existing LibraryEntry while preserving existing metadata
 * (title, total_chapters, added_at, cover_url, author, entry_id).
 */
export function mergePartialLibraryEntry(
  existing: LibraryEntry | undefined,
  partial: PartialLibraryUpdateDTO,
  fallbackMangaId: string
): LibraryEntry {
  const mangaId = partial.manga_id ? String(partial.manga_id) : existing?.manga_id || fallbackMangaId;

  return {
    manga_id: mangaId,
    title: partial.title?.trim() || existing?.title || mangaId,
    status: partial.status ? normalizeStatus(partial.status) : existing?.status || 'plan_to_read',
    chapter:
      typeof partial.chapter === 'number' && Number.isFinite(partial.chapter)
        ? Math.floor(partial.chapter)
        : existing?.chapter ?? 0,
    total_chapters:
      typeof partial.total_chapters === 'number' && Number.isFinite(partial.total_chapters)
        ? Math.floor(partial.total_chapters)
        : existing?.total_chapters,
    version:
      typeof partial.version === 'number' && Number.isFinite(partial.version)
        ? Math.floor(partial.version)
        : existing?.version ?? 1,
    added_at: partial.added_at ?? existing?.added_at,
    updated_at: partial.updated_at ?? existing?.updated_at,
    entry_id:
      partial.entry_id !== undefined && partial.entry_id !== null
        ? String(partial.entry_id)
        : existing?.entry_id,
    cover_url: existing?.cover_url,
    cover_fallback: existing?.cover_fallback,
    author: existing?.author,
  };
}

/**
 * Normalizes user payloads returned by /api/auth/register, /api/auth/login, or /api/me.
 */
export function mapUserDTO(raw: unknown): User {
  const obj =
    typeof raw === 'object' && raw !== null
      ? ('user' in raw && typeof (raw as { user?: unknown }).user === 'object' && (raw as { user?: unknown }).user !== null
          ? ((raw as { user: Record<string, unknown> }).user)
          : (raw as Record<string, unknown>))
      : {};

  return {
    id: String(obj.id ?? obj.user_id ?? ''),
    username: String(obj.username ?? ''),
    email: typeof obj.email === 'string' ? obj.email : undefined,
    display_name: typeof obj.display_name === 'string' ? obj.display_name : undefined,
    created_at: typeof obj.created_at === 'string' ? obj.created_at : undefined,
  };
}
