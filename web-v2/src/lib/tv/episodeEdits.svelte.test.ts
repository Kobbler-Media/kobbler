import { describe, expect, it } from 'vitest';
import type { TvEpisode } from '#lib/api/types.js';
import { EpisodeEdits } from './episodeEdits.svelte.js';

const ep = { id: 'a', watched: false, want_status: 'none' } as TvEpisode;
const ok = async () => {};
const fail = async () => {
	throw new Error('no');
};

describe('EpisodeEdits', () => {
	it('shows a change at once and keeps it until the reload', async () => {
		const edits = new EpisodeEdits();
		const saving = edits.write('a', { watched: true }, ok);
		expect(edits.apply(ep).watched).toBe(true);
		edits.reloaded();
		expect(edits.apply(ep).watched).toBe(true);
		await saving;
		expect(edits.apply(ep).watched).toBe(true);
		edits.reloaded();
		expect(edits.apply(ep)).toBe(ep);
	});

	it('takes back only the change that failed', async () => {
		const edits = new EpisodeEdits();
		const want = edits.write('a', { want_status: 'wanted' }, ok);
		await expect(edits.write('a', { watched: true }, fail)).rejects.toThrow('no');
		await want;
		expect(edits.apply(ep)).toMatchObject({ watched: false, want_status: 'wanted' });
	});

	it('sends writes in the order they were made', async () => {
		const edits = new EpisodeEdits();
		const sent: string[] = [];
		const slow = edits.write('a', { watched: true }, async () => {
			await new Promise((r) => setTimeout(r, 5));
			sent.push('on');
		});
		const quick = edits.write('a', { watched: false }, async () => void sent.push('off'));
		expect(edits.apply(ep).watched).toBe(false);
		await Promise.all([slow, quick]);
		expect(sent).toEqual(['on', 'off']);
	});
});
