import type { MigrationImportResult, MigrationCandidate, MigrationRootFolder } from '#lib/api/settings.js';
import type { MediaRoot, MigrationService } from '#lib/api/types.js';

export const SERVICES: Record<
  MigrationService,
  { label: string; placeholder: string; things: string; rootType: MediaRoot['media_type']; urlKey: string; apiKey: string }
> = {
  sonarr: { label: 'Sonarr', placeholder: 'http://sonarr:8989', things: 'shows', rootType: 'tv', urlKey: 'sonarr_url', apiKey: 'sonarr_api_key' },
  radarr: { label: 'Radarr', placeholder: 'http://radarr:7878', things: 'movies', rootType: 'movie', urlKey: 'radarr_url', apiKey: 'radarr_api_key' }
};

export type FilterId = 'airing' | 'ended' | 'monitored' | 'missing' | 'hasFiles';

export const FILTERS: Record<MigrationService, { id: FilterId; label: string }[]> = {
  sonarr: [
    { id: 'airing', label: 'Still airing' },
    { id: 'ended', label: 'Ended' },
    { id: 'monitored', label: 'Monitored' },
    { id: 'missing', label: 'Missing episodes' }
  ],
  radarr: [
    { id: 'missing', label: 'Missing files' },
    { id: 'hasFiles', label: 'Has files' },
    { id: 'monitored', label: 'Monitored' }
  ]
};

export const DEFAULT_FILTERS: Record<MigrationService, FilterId[]> = { sonarr: ['airing'], radarr: ['missing'] };

export function missingEpisodes(item: MigrationCandidate): boolean {
  return !!item.episode_stats && item.episode_stats.with_file < item.episode_stats.total;
}

function matches(service: MigrationService, f: FilterId, item: MigrationCandidate): boolean {
  if (f === 'monitored') return item.monitored;
  if (service === 'sonarr') {
    if (f === 'airing') return item.source_status === 'continuing' || item.source_status === 'upcoming';
    if (f === 'ended') return item.source_status === 'ended';
    if (f === 'missing') return missingEpisodes(item);
    return false;
  }
  if (f === 'missing') return item.monitored && !item.has_files;
  if (f === 'hasFiles') return item.has_files;
  return false;
}

/** Quick picks only take titles that can be imported and are not in the library yet. */
export function autoSelect(service: MigrationService, items: MigrationCandidate[], filters: FilterId[]): Set<string> {
  const out = new Set<string>();
  for (const item of items) {
    if (!item.tmdb_id || item.import_status === 'exists') continue;
    if (filters.some((f) => matches(service, f, item))) out.add(item.tmdb_id);
  }
  return out;
}

export function searchItems(items: MigrationCandidate[], query: string): MigrationCandidate[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((i) => i.title.toLowerCase().includes(q) || (i.year !== null && String(i.year).includes(q)));
}

export function selectableIds(items: MigrationCandidate[]): string[] {
  return items.flatMap((i) => (i.tmdb_id ? [i.tmdb_id] : []));
}

export interface Summary {
  total: number;
  fresh: number;
  existing: number;
  noTmdb: number;
  selected: number;
  willWant: number;
}

export function summarize(items: MigrationCandidate[], selected: Set<string>): Summary {
  return {
    total: items.length,
    fresh: items.filter((i) => i.tmdb_id && i.import_status === 'new').length,
    existing: items.filter((i) => i.import_status === 'exists').length,
    noTmdb: items.filter((i) => !i.tmdb_id).length,
    selected: items.filter((i) => i.tmdb_id && selected.has(i.tmdb_id)).length,
    willWant: items.filter((i) => i.will_want && i.tmdb_id && selected.has(i.tmdb_id)).length
  };
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function summaryLine(s: Summary): string {
  const parts = [`${s.total} in total`, `${s.fresh} new`, `${s.existing} already in your library`];
  if (s.noTmdb) parts.push(`${s.noTmdb} without a TMDB match`);
  parts.push(`${s.selected} selected`);
  return parts.join(', ') + '.';
}

export function itemDetail(service: MigrationService, item: MigrationCandidate): string {
  const parts: string[] = [];
  if (item.year) parts.push(String(item.year));
  if (service === 'sonarr') {
    if (item.source_status) parts.push(item.source_status.charAt(0).toUpperCase() + item.source_status.slice(1));
    if (item.episode_stats) parts.push(`${item.episode_stats.with_file} of ${plural(item.episode_stats.total, 'episode')}`);
  } else {
    parts.push(item.has_files ? 'Has file' : 'Missing');
  }
  if (!item.monitored) parts.push('Not monitored');
  return parts.join(' · ');
}

export function importBadge(item: MigrationCandidate): { label: string; tone: 'ok' | 'warn' | 'muted' } {
  if (!item.tmdb_id) return { label: 'No TMDB match', tone: 'warn' };
  if (item.import_status === 'exists') return { label: 'In library', tone: 'muted' };
  return { label: 'New', tone: 'ok' };
}

export function rootsFor(service: MigrationService, roots: MediaRoot[]): MediaRoot[] {
  return roots.filter((r) => r.enabled && r.media_type === SERVICES[service].rootType);
}

/** Fills in the server's suggestion for folders the admin has not mapped yet. */
export function withSuggestions(mapping: Record<string, string>, folders: MigrationRootFolder[]): Record<string, string> {
  const out = { ...mapping };
  for (const f of folders) if (!out[f.path] && f.suggested_media_root_id) out[f.path] = f.suggested_media_root_id;
  return out;
}

export function unmapped(folders: MigrationRootFolder[], mapping: Record<string, string>): string[] {
  return folders.filter((f) => !mapping[f.path]).map((f) => f.path);
}

export function mergeResults(results: MigrationImportResult[]): MigrationImportResult {
  return {
    imported: results.reduce((n, r) => n + r.imported, 0),
    skipped: results.reduce((n, r) => n + r.skipped, 0),
    wants_enqueued: results.reduce((n, r) => n + r.wants_enqueued, 0),
    skipped_reasons: results.flatMap((r) => r.skipped_reasons),
    scans_triggered: [...new Set(results.flatMap((r) => r.scans_triggered))]
  };
}

/** Sonarr wants are queued later by each show's episode job, so its count is always 0. */
export function resultLines(r: MigrationImportResult, opts: { wantMissing: boolean; shows: boolean }): string[] {
  const lines = [`Imported ${plural(r.imported, 'title')}. Details and artwork are filled in in the background.`];
  if (r.wants_enqueued) lines.push(`Searching for ${plural(r.wants_enqueued, 'missing movie')}.`);
  if (opts.wantMissing && opts.shows && r.imported) lines.push('Missing episodes are searched for once each show is matched.');
  if (r.scans_triggered.length) lines.push(`Linking existing files in ${plural(r.scans_triggered.length, 'folder')}.`);
  if (r.skipped) lines.push(`Skipped ${plural(r.skipped, 'title')}.`);
  return lines;
}
