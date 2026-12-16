import {
  CatalogMangaDTO,
  CoverArtworkFallback,
  DiscussionRoom,
  Genre,
  LibraryItemDTO,
  NotificationItem,
  User,
} from '../types/models';

/**
 * Isolated development mock dataset for MangaHub.
 * Uses the exact Go/Gin backend DTO shapes so mock-only fields never become
 * hidden requirements for the live REST adapter.
 */

export const MOCK_DEMO_USER: User = {
  id: 'usr_mock_01',
  username: 'alice',
  email: 'alice@example.test',
  display_name: 'Alice Takahashi',
  created_at: '2026-09-14T08:30:00Z',
};

export const MOCK_GENRES: Genre[] = [
  { id: 'gnr_seinen', name: 'Seinen', slug: 'seinen', count: 6 },
  { id: 'gnr_scifi', name: 'Sci-Fi', slug: 'sci-fi', count: 3 },
  { id: 'gnr_historical', name: 'Historical', slug: 'historical', count: 2 },
  { id: 'gnr_mystery', name: 'Mystery', slug: 'mystery', count: 3 },
  { id: 'gnr_fantasy', name: 'Dark Fantasy', slug: 'dark-fantasy', count: 3 },
  { id: 'gnr_slice', name: 'Slice of Life', slug: 'slice-of-life', count: 3 },
  { id: 'gnr_drama', name: 'Drama', slug: 'drama', count: 4 },
  { id: 'gnr_adventure', name: 'Adventure', slug: 'adventure', count: 3 },
];

export const MOCK_COVER_FALLBACKS: Record<string, CoverArtworkFallback> = {
  'mng-clockwork-archivist': {
    palette: ['#1E2430', '#11151C'],
    accent: '#D97706',
    pattern: 'grid',
    issueLabel: 'VOL. 04',
    kanjiMark: '真鍮',
  },
  'mng-ash-vanguard': {
    palette: ['#231C22', '#131015'],
    accent: '#E11D48',
    pattern: 'lines',
    issueLabel: 'VOL. 07',
    kanjiMark: '子午',
  },
  'mng-paper-harbor': {
    palette: ['#1B282C', '#10181B'],
    accent: '#14B8A6',
    pattern: 'arcs',
    issueLabel: 'COMPLETE',
    kanjiMark: '紙港',
  },
  'mng-obsidian-kiln': {
    palette: ['#26211C', '#14110E'],
    accent: '#F59E0B',
    pattern: 'blocks',
    issueLabel: 'HIATUS',
    kanjiMark: '九冬',
  },
  'mng-quiet-acoustics': {
    palette: ['#1D2131', '#111420'],
    accent: '#6366F1',
    pattern: 'radial',
    issueLabel: 'VOL. 03',
    kanjiMark: '残響',
  },
  'mng-drift-archipelago': {
    palette: ['#17252B', '#0E171C'],
    accent: '#38BDF8',
    pattern: 'steps',
    issueLabel: 'VOL. 06',
    kanjiMark: '霧列',
  },
};

export const MOCK_MANGA_CATALOG_DTOS: CatalogMangaDTO[] = [
  {
    id: 'mng-kurogane-drift',
    title: 'Kurogane Drift',
    author: 'Kenji Morimoto',
    description:
      'In a rain-drenched industrial ward crisscrossed by obsolete freight rails, night courier Daichi transports sealed archival cartridges between autonomous city districts—until a missing railcar manifest implicates the transit guild itself.',
    genres: ['Seinen', 'Sci-Fi', 'Mystery'],
    status: 'ongoing',
    total_chapters: 68,
    cover_url: '/src/assets/images/cover_kurogane_drift_1796910872382.jpg',
  },
  {
    id: 'mng-wisteria-blade',
    title: 'Bridge of Pale Wisteria',
    author: 'Haruka Shimizu',
    description:
      'A retired provincial magistrate turned wandering sword-smith returns to a misted river valley every spring to inspect blades forged by his former apprentices, uncovering quiet vendettas etched into their folded steel.',
    genres: ['Historical', 'Seinen', 'Drama'],
    status: 'ongoing',
    total_chapters: 54,
    cover_url: '/src/assets/images/cover_wisteria_blade_1796910869469.jpg',
  },
  {
    id: 'mng-glass-greenhouse',
    title: 'The Glass Herbarium',
    author: 'Aoi Fujisawa',
    description:
      'Hired to catalog a century-old iron conservatory before its demolition, junior illustrator Natsuki discovers pressed botanical plates annotated with ciphered coordinates leading to extinct highland flora.',
    genres: ['Slice of Life', 'Mystery'],
    status: 'ongoing',
    total_chapters: 41,
    cover_url: '/src/assets/images/cover_glass_greenhouse_1796910871031.jpg',
  },
  {
    id: 'mng-orbital-relay',
    title: 'Orbital Relay 09',
    author: 'Tetsuro Sakamoto',
    description:
      'Assigned to a five-person maintenance rotation on a decaying geostationary communications array, EVA technician Masato intercepts an unscheduled telemetry burst echoing from a decommissioned lunar probe.',
    genres: ['Sci-Fi', 'Seinen', 'Drama'],
    status: 'ongoing',
    total_chapters: 79,
    cover_url: '/src/assets/images/cover_orbital_relay_1796910871705.jpg',
  },
  {
    id: 'mng-salt-citadel',
    title: 'Cartographer of the Salt Citadel',
    author: 'Sora Watanabe',
    description:
      'Along a receding inland sea where terraced fortresses are carved directly into living salt cliffs, imperial surveyor Kael charts shifting sinkholes before each monsoon season redraws the borders of the realm.',
    genres: ['Dark Fantasy', 'Adventure', 'Seinen'],
    status: 'ongoing',
    total_chapters: 92,
    cover_url: '/src/assets/images/cover_salt_citadel_1796910872866.jpg',
  },
  {
    id: 'mng-midnight-ramen',
    title: 'Lantern Alley Counter',
    author: 'Yuki Nishida',
    description:
      'Open only between midnight and first train in a quiet Sapporo side street, a seven-seat broth counter becomes an understated crossroads for night-shift nurses, sound engineers, and insomniac writers.',
    genres: ['Slice of Life', 'Drama'],
    status: 'completed',
    total_chapters: 48,
    cover_url: '/src/assets/images/cover_midnight_ramen_1796910874085.jpg',
  },
  {
    id: 'mng-clockwork-archivist',
    title: 'Chronicle of the Brass Index',
    author: 'Makoto Hayashi',
    description:
      'In a subterranean library regulated by hydraulic pendulums, apprentice clerk Mirei restores damaged punch-card ledgers that govern trade routes across three mountain provinces.',
    genres: ['Mystery', 'Historical', 'Adventure'],
    status: 'ongoing',
    total_chapters: 33,
  },
  {
    id: 'mng-ash-vanguard',
    title: 'Ashen Meridian',
    author: 'Daiki Kurosawa',
    description:
      'Following a decade-long volcanic winter, mobile geodesic survey teams cross frozen ash plains searching for dormant geothermal spires capable of sustaining new settlements.',
    genres: ['Dark Fantasy', 'Sci-Fi', 'Seinen'],
    status: 'ongoing',
    total_chapters: 61,
  },
  {
    id: 'mng-paper-harbor',
    title: 'Paper Harbor Letters',
    author: 'Emi Kawamura',
    description:
      'Two sisters inherit a coastal printshop specializing in maritime tide charts and hand-set stationery, piecing together decades of unsent correspondence left inside the shop’s type cases.',
    genres: ['Slice of Life', 'Drama'],
    status: 'completed',
    total_chapters: 24,
  },
  {
    id: 'mng-obsidian-kiln',
    title: 'Kiln of Nine Winters',
    author: 'Naoki Endo',
    description:
      'In a remote ceramicist clan bound by strict seasonal firings, a young glaze chemist challenges traditional wood-ash formulas while dark folklore resurfaces around the mountain clay pits.',
    genres: ['Dark Fantasy', 'Seinen'],
    status: 'hiatus',
    total_chapters: 37,
  },
  {
    id: 'mng-quiet-acoustics',
    title: 'Reverberation Room',
    author: 'Chihiro Sato',
    description:
      'An architectural acoustician traveling Japan to restore aging municipal concert halls discovers that every timber ceiling preserves the unspoken history of the townspeople who built it.',
    genres: ['Drama', 'Slice of Life'],
    status: 'ongoing',
    total_chapters: 29,
  },
  {
    id: 'mng-drift-archipelago',
    title: 'Tidebreakers of Kiri',
    author: 'Ryohei Takeda',
    description:
      'Young hydrographers pilot solar skiffs across a fog-bound archipelago to chart submerged basalt reefs and escort inter-island supply vessels safely through shifting currents.',
    genres: ['Adventure', 'Sci-Fi'],
    status: 'ongoing',
    total_chapters: 52,
  },
];

/**
 * Flat backend LibraryItemDTO records (no nested `manga` object).
 */
export const INITIAL_MOCK_LIBRARY_DTOS: LibraryItemDTO[] = [
  {
    manga_id: 'mng-kurogane-drift',
    title: 'Kurogane Drift',
    status: 'reading',
    chapter: 64,
    total_chapters: 68,
    version: 5,
    added_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-12-09T18:10:00Z',
  },
  {
    manga_id: 'mng-orbital-relay',
    title: 'Orbital Relay 09',
    status: 'reading',
    chapter: 77,
    total_chapters: 79,
    version: 8,
    added_at: '2026-09-20T09:15:00Z',
    updated_at: '2026-12-09T21:40:00Z',
  },
  {
    manga_id: 'mng-wisteria-blade',
    title: 'Bridge of Pale Wisteria',
    status: 'reading',
    chapter: 50,
    total_chapters: 54,
    version: 4,
    added_at: '2026-10-12T12:00:00Z',
    updated_at: '2026-12-07T20:05:00Z',
  },
  {
    manga_id: 'mng-salt-citadel',
    title: 'Cartographer of the Salt Citadel',
    status: 'plan_to_read',
    chapter: 0,
    total_chapters: 92,
    version: 1,
    added_at: '2026-11-28T15:30:00Z',
    updated_at: '2026-11-28T15:30:00Z',
  },
  {
    manga_id: 'mng-glass-greenhouse',
    title: 'The Glass Herbarium',
    status: 'reading',
    chapter: 39,
    total_chapters: 41,
    version: 3,
    added_at: '2026-11-05T11:20:00Z',
    updated_at: '2026-12-08T16:15:00Z',
  },
  {
    manga_id: 'mng-midnight-ramen',
    title: 'Lantern Alley Counter',
    status: 'completed',
    chapter: 48,
    total_chapters: 48,
    version: 6,
    added_at: '2026-09-18T14:00:00Z',
    updated_at: '2026-10-22T22:10:00Z',
  },
  {
    manga_id: 'mng-obsidian-kiln',
    title: 'Kiln of Nine Winters',
    status: 'dropped',
    chapter: 14,
    total_chapters: 37,
    version: 2,
    added_at: '2026-09-29T19:00:00Z',
    updated_at: '2026-10-19T13:45:00Z',
  },
];

export const INITIAL_MOCK_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'ntf_sim_01',
    manga_id: 'mng-orbital-relay',
    manga_title: 'Orbital Relay 09',
    chapter_number: 79,
    chapter_title: 'Apogee Drift',
    received_at: '2026-12-10T04:02:00Z',
    read: false,
    source: 'simulated',
    transport_label: 'Simulated UDP Feed',
  },
  {
    id: 'ntf_sim_02',
    manga_id: 'mng-kurogane-drift',
    manga_title: 'Kurogane Drift',
    chapter_number: 68,
    chapter_title: 'Signal Box 05',
    received_at: '2026-12-09T14:21:00Z',
    read: false,
    source: 'simulated',
    transport_label: 'Simulated UDP Feed',
  },
  {
    id: 'ntf_sim_03',
    manga_id: 'mng-glass-greenhouse',
    manga_title: 'The Glass Herbarium',
    chapter_number: 41,
    chapter_title: 'Pressed Specimen No. 19',
    received_at: '2026-12-09T09:16:00Z',
    read: false,
    source: 'simulated',
    transport_label: 'Simulated UDP Feed',
  },
  {
    id: 'ntf_sim_04',
    manga_id: 'mng-wisteria-blade',
    manga_title: 'Bridge of Pale Wisteria',
    chapter_number: 54,
    chapter_title: 'Cedar Watermark',
    received_at: '2026-12-08T11:02:00Z',
    read: true,
    source: 'simulated',
    transport_label: 'Simulated UDP Feed',
  },
  {
    id: 'ntf_sim_05',
    manga_id: 'mng-salt-citadel',
    manga_title: 'Cartographer of the Salt Citadel',
    chapter_number: 92,
    chapter_title: 'Tide Line Meridian',
    received_at: '2026-12-07T16:41:00Z',
    read: true,
    source: 'simulated',
    transport_label: 'Simulated UDP Feed',
  },
];

export const INITIAL_MOCK_ROOMS: DiscussionRoom[] = [
  {
    id: 'room-general',
    name: 'General Reading Lounge',
    topic: 'Weekly chapter releases, recommendations, and tankobon print editions.',
    active_readers: 18,
    last_activity_at: '2026-12-10T05:12:00Z',
    spoiler_policy: 'no_spoilers',
    source: 'simulated',
  },
  {
    id: 'room-kurogane-drift',
    manga_id: 'mng-kurogane-drift',
    name: 'Kurogane Drift',
    topic: 'Chapter 68 breakdown — transit guild manifests and Signal Box 05 theories.',
    active_readers: 11,
    last_activity_at: '2026-12-10T04:48:00Z',
    spoiler_policy: 'latest_chapter',
    source: 'simulated',
  },
  {
    id: 'room-orbital-relay',
    manga_id: 'mng-orbital-relay',
    name: 'Orbital Relay 09',
    topic: 'Hard sci-fi technical notes, orbital trajectories, and Ch. 79 discussion.',
    active_readers: 9,
    last_activity_at: '2026-12-10T04:19:00Z',
    spoiler_policy: 'latest_chapter',
    source: 'simulated',
  },
  {
    id: 'room-wisteria-blade',
    manga_id: 'mng-wisteria-blade',
    name: 'Bridge of Pale Wisteria',
    topic: 'Sumi-e panel composition and historical swordsmithing commentary.',
    active_readers: 6,
    last_activity_at: '2026-12-09T22:35:00Z',
    spoiler_policy: 'open',
    source: 'simulated',
  },
  {
    id: 'room-salt-citadel',
    manga_id: 'mng-salt-citadel',
    name: 'Cartographer of the Salt Citadel',
    topic: 'Worldbuilding maps, monsoon border shifts, and cliff architecture.',
    active_readers: 7,
    last_activity_at: '2026-12-09T19:10:00Z',
    spoiler_policy: 'latest_chapter',
    source: 'simulated',
  },
];
