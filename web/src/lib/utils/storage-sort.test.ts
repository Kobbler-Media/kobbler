import { describe, expect, it } from 'vitest';
import { isStorageSort, nextSortOptions, watchedLabel, withSortAt } from './storage-sort.js';

describe('stacked storage sorts', () => {
  it.each([
    ['size_desc', true],
    ['watched_asc,size_desc', true],
    ['file_date_asc,watched_asc,size_desc', true],
    ['size_desc,size_asc', false],
    ['size_desc,title', false],
    ['title', false],
    ['', false],
    [null, false]
  ])('%s is valid: %s', (sort, valid) => {
    expect(isStorageSort(sort)).toBe(valid);
  });

  it('offers only the columns not already sorted by', () => {
    const offered = (sort: string) => nextSortOptions(sort).map((o) => o.value);
    expect(offered('size_desc')).toEqual([
      'file_date_asc',
      'file_date_desc',
      'watched_asc',
      'watched_desc'
    ]);
    expect(offered('size_desc,watched_asc,file_date_asc')).toEqual([]);
  });

  it('replaces a level, dropping lower ones it clashes with, and cuts at a cleared one', () => {
    expect(withSortAt('size_desc', 1, 'watched_asc')).toBe('size_desc,watched_asc');
    expect(withSortAt('size_desc,watched_asc,file_date_asc', 1, '')).toBe('size_desc');
    expect(withSortAt('size_desc,watched_asc,file_date_asc', 1, 'file_date_desc')).toBe(
      'size_desc,file_date_desc'
    );
    expect(withSortAt('size_desc,watched_asc', 0, 'watched_desc')).toBe('watched_desc');
    expect(withSortAt('size_desc,watched_asc', 0, 'title')).toBe('title');
  });

  it('labels when a title was last watched', () => {
    expect(watchedLabel({ size_bytes: 1 }, 'watched')).toBe('Never watched');
    expect(watchedLabel({ size_bytes: 1, last_watched: '2024-03-05T12:00:00Z' }, 'read')).toMatch(
      /^Last read .*2024/
    );
    expect(watchedLabel({}, 'watched')).toBeNull();
  });
});
