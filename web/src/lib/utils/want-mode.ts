// Wording mirrors kobapp's WantShowDialog so every client names the modes the same way.
export type WantOption = { value: string; label: string };

const NOTHING: WantOption = { value: 'none', label: 'Nothing' };

export const SHOW_WANT_OPTIONS: WantOption[] = [
  { value: 'all', label: 'All episodes' },
  { value: 'new_only', label: 'New episodes' },
  { value: 'fill_gaps', label: 'Gaps only' },
  NOTHING
];

export const LEAGUE_WANT_OPTIONS: WantOption[] = [
  { value: 'all', label: 'All events' },
  { value: 'new_only', label: 'New events' },
  { value: 'fill_gaps', label: 'Gaps only' },
  NOTHING
];

export const AUTHOR_WANT_OPTIONS: WantOption[] = [
  { value: 'all', label: 'All books' },
  { value: 'new_only', label: 'New books' },
  NOTHING
];

export const SERIES_WANT_OPTIONS: WantOption[] = [
  { value: 'all', label: 'All books' },
  { value: 'new_only', label: 'New books' },
  { value: 'fill_gaps', label: 'Gaps only' },
  NOTHING,
  { value: 'inherit', label: 'Same as author' }
];

export const PERSON_WANT_OPTIONS: WantOption[] = [
  { value: 'all', label: 'All their films' },
  { value: 'new_only', label: 'Their new films' },
  NOTHING
];

/** The label for a mode that wants something, else null. */
export function wantingLabel(
  options: WantOption[],
  mode: string | null | undefined
): string | null {
  if (!mode || mode === 'none' || mode === 'inherit') return null;
  return options.find((o) => o.value === mode)?.label ?? null;
}
