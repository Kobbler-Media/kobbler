import { describe, expect, it } from 'vitest';
import { SERIES_WANT_OPTIONS, SHOW_WANT_OPTIONS, wantingLabel } from './want-mode';

describe('wantingLabel', () => {
  it.each([
    [SHOW_WANT_OPTIONS, 'all', 'All episodes'],
    [SHOW_WANT_OPTIONS, 'fill_gaps', 'Gaps only'],
    [SHOW_WANT_OPTIONS, 'none', null],
    [SHOW_WANT_OPTIONS, undefined, null],
    [SERIES_WANT_OPTIONS, 'inherit', null],
    [SERIES_WANT_OPTIONS, 'new_only', 'New books']
  ])('%#: %s -> %s', (options, mode, label) => {
    expect(wantingLabel(options, mode)).toBe(label);
  });
});
