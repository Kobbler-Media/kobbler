import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getAuthors,
  getSportsLeagues,
  getTvShows,
  listSeries,
  setSportsLeagueAutoWant,
  setTvShowAutoWant,
  updateAuthorAutoWant,
  updatePersonAutoWant,
  updateSeriesAutoWant
} from './client';

function stubFetch(status: number, body?: unknown) {
  const fetch = vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: body === undefined ? {} : { 'content-type': 'application/json' }
      })
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe('want-mode edits', () => {
  it.each([
    [
      'tv show',
      () => setTvShowAutoWant('s1', 'new_only'),
      '/api/v1/admin/tv/shows/s1/auto-want',
      'POST',
      'new_only'
    ],
    [
      'sports league',
      () => setSportsLeagueAutoWant('l1', 'fill_gaps'),
      '/api/v1/admin/sports/leagues/l1/auto-want',
      'POST',
      'fill_gaps'
    ],
    [
      'author',
      () => updateAuthorAutoWant('a1', 'all'),
      '/api/v1/library/authors/a1/auto-want',
      'PUT',
      'all'
    ],
    [
      'series',
      () => updateSeriesAutoWant('r1', 'inherit'),
      '/api/v1/library/series/r1/auto-want',
      'PUT',
      'inherit'
    ],
    [
      'person',
      () => updatePersonAutoWant('p1', 'none'),
      '/api/v1/admin/people/p1/auto-want',
      'PUT',
      'none'
    ]
  ])('%s sends only the mode', async (_, call, path, method, mode) => {
    const fetch = stubFetch(204);
    await call();
    expect(fetch).toHaveBeenCalledWith(
      path,
      expect.objectContaining({ method, body: JSON.stringify({ auto_want_mode: mode }) })
    );
  });

  it.each([
    ['tv shows', () => getTvShows({ wanting: true }), '/api/v1/admin/tv/shows?wanting=true'],
    [
      'sports leagues',
      () => getSportsLeagues({ wanting: true }),
      '/api/v1/admin/sports/leagues?wanting=true'
    ],
    ['authors', () => getAuthors({ wanting: true }), '/api/v1/library/authors?wanting=true'],
    ['series', () => listSeries({ wanting: true }), '/api/v1/library/series?wanting=true']
  ])('filters %s by wanting', async (_, call, path) => {
    const fetch = stubFetch(200, { items: [], next_cursor: null });
    await call();
    expect(fetch).toHaveBeenCalledWith(path, expect.anything());
  });
});
