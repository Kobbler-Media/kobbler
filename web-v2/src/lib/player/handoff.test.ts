import { describe, expect, it } from 'vitest';
import type { WatchProgress } from '#lib/api/types.js';
import { judgeHandoff, type HandoffContext } from './handoff.js';

const p = (over: Partial<WatchProgress> = {}): WatchProgress => ({
	media_type: 'episode',
	media_id: 'e1',
	scope_id: 'show1',
	position_seconds: 900,
	duration_seconds: 1800,
	watched: false,
	client_id: 'tv',
	client_label: 'Living room TV',
	saved_at: '2026-12-17T10:00:00Z',
	...over
});
const ctx: HandoffContext = {
	scopeId: 'show1',
	clientId: 'me',
	since: Date.parse('2026-12-17T09:00:00Z'),
	playing: false,
	mediaId: 'e1',
	position: 100
};

describe('judgeHandoff', () => {
	it.each([
		['a newer save from another device', p(), ctx, 'offer'],
		['another episode of the show', p({ media_id: 'e2', position_seconds: 50 }), ctx, 'offer'],
		['our own save', p({ client_id: 'me' }), ctx, 'ignore'],
		['another show', p({ scope_id: 'show2' }), ctx, 'ignore'],
		['an older save', p({ saved_at: '2026-12-17T08:00:00Z' }), ctx, 'ignore'],
		['while playing here', p(), { ...ctx, playing: true }, 'ignore'],
		['about where we are', p({ position_seconds: 120 }), ctx, 'absorb'],
		['no scope known yet', p(), { ...ctx, scopeId: null }, 'ignore']
	])('%s', (_l, progress, c, want) => {
		expect(judgeHandoff(progress, c)).toBe(want);
	});
});
