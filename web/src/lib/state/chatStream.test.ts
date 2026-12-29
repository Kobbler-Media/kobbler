import { describe, expect, it } from 'vitest';
import { createChatParser } from './chatStream.js';

const delta = (t: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n`;

describe('chat stream parser', () => {
	it('parses deltas split across chunks', () => {
		const feed = createChatParser();
		const all = delta('Hel') + delta('lo');
		const a = feed(all.slice(0, 20));
		const b = feed(all.slice(20));
		expect([...a, ...b]).toEqual([
			{ kind: 'delta', text: 'Hel' },
			{ kind: 'delta', text: 'lo' }
		]);
	});

	it('parses a sources frame and ignores DONE', () => {
		const feed = createChatParser();
		const out = feed(
			'event: sources\ndata: [{"type":"movie","id":"m1","title":"Dune","url":"/movies/m1","cover_url":"/c","year":2021}]\n' +
				'data: [DONE]\n'
		);
		expect(out).toEqual([
			{
				kind: 'sources',
				sources: [
					{ type: 'movie', id: 'm1', title: 'Dune', url: '/movies/m1', coverUrl: '/c', year: 2021 }
				]
			}
		]);
	});

	it('only applies an event type to the next data line', () => {
		const feed = createChatParser();
		const out = feed('event: sources\ndata: [] \n' + delta('x'));
		expect(out).toEqual([
			{ kind: 'sources', sources: [] },
			{ kind: 'delta', text: 'x' }
		]);
	});
});
