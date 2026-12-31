import { beforeEach, expect, it, vi } from 'vitest';
import { unplayedPicks } from './unplayed.js';

const kept = new Map<string, string>();
beforeEach(() => {
	kept.clear();
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v)
	});
});

it('remembers a pick that never played over a reload, until it plays', () => {
	unplayedPicks().add('rd|a|1');
	const reloaded = unplayedPicks();
	expect([reloaded.has('rd|a|1'), reloaded.has('rd|b|1')]).toEqual([true, false]);
	reloaded.delete('rd|a|1');
	expect(unplayedPicks().has('rd|a|1')).toBe(false);
});

it.each([
	['unreadable', () => kept.set('kobbler.unplayed-streams', '{')],
	['refused', () => vi.stubGlobal('sessionStorage', undefined)]
])('still remembers within the page when storage is %s', (_, spoil) => {
	spoil();
	const picks = unplayedPicks();
	picks.add('rd|a|1');
	expect(picks.has('rd|a|1')).toBe(true);
});
