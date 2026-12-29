import { describe, expect, it, vi } from 'vitest';
import { parsePlayRequest, type PlayRequest } from '../request.js';
import type { StreamSource } from './source.svelte.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, p: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_m, k: string) => p[k])
}));
const { ChosenStream } = await import('./chosen.js');

const req = (kind: string, id: string, qs: string) =>
	parsePlayRequest(kind, id, new URLSearchParams(qs)) as PlayRequest;
const source = {} as StreamSource;

describe('a stream chosen before playing', () => {
	it.each([
		['the title it was chosen for', req('movie', 'm1', 'debrid=1'), source],
		['wherever that starts', req('movie', 'm1', 'debrid=1&from=0'), source],
		['another title', req('movie', 'm2', 'debrid=1'), null],
		['the same id as an episode', req('episode', 'm1', 'debrid=1'), null]
	])('is for %s', (_name, asked, want) => {
		const chosen = new ChosenStream();
		chosen.set(req('movie', 'm1', 'debrid=1'), source);
		expect(chosen.take(asked)).toBe(want);
	});

	it('is used once, so Play later picks for itself again', () => {
		const chosen = new ChosenStream();
		chosen.set(req('movie', 'm1', 'debrid=1'), source);
		chosen.take(req('movie', 'm1', 'debrid=1'));
		expect(chosen.take(req('movie', 'm1', 'debrid=1'))).toBeNull();
	});

	it('is forgotten when the player never opened', () => {
		const chosen = new ChosenStream();
		chosen.set(req('movie', 'm1', 'debrid=1'), source);
		chosen.clear();
		expect(chosen.take(req('movie', 'm1', 'debrid=1'))).toBeNull();
	});
});
