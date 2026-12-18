import { describe, expect, it } from 'vitest';
import type { MigrationImportResult, MigrationCandidate } from '#lib/api/settings.js';
import type { MediaRoot } from '#lib/api/types.js';
import {
  autoSelect,
  importBadge,
  itemDetail,
  mergeResults,
  resultLines,
  rootsFor,
  searchItems,
  selectableIds,
  summarize,
  summaryLine,
  unmapped,
  withSuggestions,
  type FilterId
} from './migration.js';

const item = (o: Partial<MigrationCandidate>): MigrationCandidate => ({
  title: 'T',
  year: 2020,
  tmdb_id: '1',
  tvdb_id: null,
  imdb_id: null,
  monitored: true,
  has_files: false,
  will_want: false,
  source_status: null,
  import_status: 'new',
  kobbler_id: null,
  source_id: 1,
  episode_stats: null,
  ...o
});

const shows = [
  item({ tmdb_id: 'airing', source_status: 'continuing', monitored: false }),
  item({ tmdb_id: 'upcoming', source_status: 'upcoming', monitored: false }),
  item({ tmdb_id: 'ended', source_status: 'ended', monitored: false }),
  item({ tmdb_id: 'mon', source_status: 'ended', monitored: true }),
  item({ tmdb_id: 'gaps', source_status: 'ended', monitored: false, episode_stats: { total: 10, with_file: 4, monitored: 0 } }),
  item({ tmdb_id: 'have', source_status: 'continuing', import_status: 'exists' }),
  item({ tmdb_id: null, source_status: 'continuing' })
];
const movies = [
  item({ tmdb_id: 'want', monitored: true, has_files: false }),
  item({ tmdb_id: 'unmon', monitored: false, has_files: false }),
  item({ tmdb_id: 'file', monitored: false, has_files: true }),
  item({ tmdb_id: 'exists', monitored: true, has_files: false, import_status: 'exists' })
];

describe('autoSelect', () => {
  it.each<[string, 'sonarr' | 'radarr', FilterId[], string[]]>([
    ['airing takes continuing and upcoming', 'sonarr', ['airing'], ['airing', 'upcoming']],
    ['ended', 'sonarr', ['ended'], ['ended', 'mon', 'gaps']],
    ['monitored', 'sonarr', ['monitored'], ['mon']],
    ['missing episodes', 'sonarr', ['missing'], ['gaps']],
    ['filters add up', 'sonarr', ['airing', 'missing'], ['airing', 'upcoming', 'gaps']],
    ['no filter picks nothing', 'sonarr', [], []],
    ['radarr missing needs monitored', 'radarr', ['missing'], ['want']],
    ['radarr has files', 'radarr', ['hasFiles'], ['file']],
    ['radarr monitored skips existing', 'radarr', ['monitored'], ['want']]
  ])('%s', (_n, service, filters, want) => {
    expect([...autoSelect(service, service === 'sonarr' ? shows : movies, filters)]).toEqual(want);
  });
});

describe('searchItems', () => {
  const list = [item({ title: 'Bad Monkey', year: 2024 }), item({ title: 'Scrubs', year: 2001 })];
  it.each([
    ['', 2],
    ['monkey', 1],
    ['  SCRUBS ', 1],
    ['2001', 1],
    ['nothing', 0]
  ])('%j', (q, n) => expect(searchItems(list, q as string)).toHaveLength(n as number));
});

describe('selection and summary', () => {
  it('select all skips titles without a TMDB id', () => {
    expect(selectableIds(shows)).toEqual(['airing', 'upcoming', 'ended', 'mon', 'gaps', 'have']);
  });
  it('counts', () => {
    const list = [item({ tmdb_id: 'a', will_want: true }), item({ tmdb_id: 'b', import_status: 'exists' }), item({ tmdb_id: null })];
    const s = summarize(list, new Set(['a', 'b', 'zzz']));
    expect(s).toEqual({ total: 3, fresh: 1, existing: 1, noTmdb: 1, selected: 2, willWant: 1 });
    expect(summaryLine(s)).toBe('3 in total, 1 new, 1 already in your library, 1 without a TMDB match, 2 selected.');
  });
});

describe('labels', () => {
  it.each<[string, 'sonarr' | 'radarr', MigrationCandidate, string]>([
    ['show', 'sonarr', item({ source_status: 'continuing', episode_stats: { total: 20, with_file: 12, monitored: 0 } }), '2020 · Continuing · 12 of 20 episodes'],
    ['one episode', 'sonarr', item({ year: null, source_status: null, episode_stats: { total: 1, with_file: 1, monitored: 0 } }), '1 of 1 episode'],
    ['movie with file', 'radarr', item({ has_files: true }), '2020 · Has file'],
    ['unmonitored movie', 'radarr', item({ monitored: false }), '2020 · Missing · Not monitored']
  ])('%s', (_n, service, it_, want) => expect(itemDetail(service, it_)).toBe(want));

  it.each<[MigrationCandidate, string]>([
    [item({ tmdb_id: null }), 'No TMDB match'],
    [item({ import_status: 'exists' }), 'In library'],
    [item({}), 'New']
  ])('badge %#', (i, label) => expect(importBadge(i).label).toBe(label));
});

describe('root folders', () => {
  const root = (id: string, media_type: MediaRoot['media_type'], enabled = true) => ({ id, media_type, enabled }) as MediaRoot;
  it('offers enabled roots of the matching type', () => {
    const roots = [root('tv', 'tv'), root('off', 'tv', false), root('mv', 'movie')];
    expect(rootsFor('sonarr', roots).map((r) => r.id)).toEqual(['tv']);
    expect(rootsFor('radarr', roots).map((r) => r.id)).toEqual(['mv']);
  });
  it('keeps admin choices over suggestions', () => {
    const folders = [
      { path: '/tv', suggested_media_root_id: 's1', suggested_media_root_name: 'TV' },
      { path: '/kids', suggested_media_root_id: 's2', suggested_media_root_name: 'Kids' },
      { path: '/other', suggested_media_root_id: null, suggested_media_root_name: null }
    ];
    const m = withSuggestions({ '/tv': 'mine' }, folders);
    expect(m).toEqual({ '/tv': 'mine', '/kids': 's2' });
    expect(unmapped(folders, m)).toEqual(['/other']);
  });
});

describe('import result', () => {
  const r = (o: Partial<MigrationImportResult>): MigrationImportResult => ({ imported: 0, skipped: 0, wants_enqueued: 0, skipped_reasons: [], scans_triggered: [], ...o });
  it('merges both services', () => {
    const m = mergeResults([
      r({ imported: 2, scans_triggered: ['a'], skipped: 1, skipped_reasons: [{ title: 'X', reason: 'No TMDB ID' }] }),
      r({ imported: 3, wants_enqueued: 2, scans_triggered: ['a', 'b'] })
    ]);
    expect(m).toEqual({ imported: 5, skipped: 1, wants_enqueued: 2, skipped_reasons: [{ title: 'X', reason: 'No TMDB ID' }], scans_triggered: ['a', 'b'] });
  });
  it.each<[string, MigrationImportResult, { wantMissing: boolean; shows: boolean }, string[]]>([
    ['one movie', r({ imported: 1 }), { wantMissing: true, shows: false }, ['Imported 1 title. Details and artwork are filled in in the background.']],
    [
      'everything',
      r({ imported: 4, wants_enqueued: 1, scans_triggered: ['a', 'b'], skipped: 2 }),
      { wantMissing: true, shows: true },
      [
        'Imported 4 titles. Details and artwork are filled in in the background.',
        'Searching for 1 missing movie.',
        'Missing episodes are searched for once each show is matched.',
        'Linking existing files in 2 folders.',
        'Skipped 2 titles.'
      ]
    ],
    ['no searching when off', r({ imported: 2 }), { wantMissing: false, shows: true }, ['Imported 2 titles. Details and artwork are filled in in the background.']]
  ])('%s', (_n, res, opts, want) => expect(resultLines(res, opts)).toEqual(want));
});
