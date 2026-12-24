import { describe, expect, it, vi } from 'vitest';
import { BLOCK, GuideStore, replaceWindow, type GuideFeed } from './guideStore.svelte.js';
import * as make from './fixtures.js';

const channel = (i: number) => make.channel({ id: `c${i}`, name: `Channel ${i}`, source: 'iptv' });
const programme = (channelId: string, start: number, end: number, title = 'p') =>
	make.programme({ id: `${channelId}@${start}`, channelId, title, start, end });

function feed(total = 200) {
	return {
		channels: vi.fn<GuideFeed['channels']>(async (offset, limit) => ({
			items: Array.from({ length: Math.min(limit, total - offset) }, (_, i) => channel(offset + i)),
			total
		})),
		programmes: vi.fn<GuideFeed['programmes']>(async (ids, from, to) =>
			ids.map((id) => ({
				channel: channel(Number(id.slice(1))),
				programmes: [programme(id, from, to)]
			}))
		)
	};
}
const settle = () => new Promise((r) => setTimeout(r));
const first60 = { channels: Array.from({ length: 60 }, (_, i) => channel(i)), total: 200 };

describe('GuideStore', () => {
	it('asks once for each missing tile, joining neighbouring hours', async () => {
		const f = feed();
		const s = new GuideStore(f, first60);
		s.want({ from: 0, to: 12 }, { from: 0, to: 2 * BLOCK });
		s.want({ from: 0, to: 15 }, { from: 0, to: 2 * BLOCK });
		expect(f.programmes.mock.calls.map((c) => [c[0].length, c[1], c[2]])).toEqual([
			[20, 0, 2 * BLOCK]
		]);
		expect(s.ready(0, 0)).toBe(false);
		await settle();
		expect(s.ready(0, 0)).toBe(true);
		s.want({ from: 0, to: 15 }, { from: 0, to: 3 * BLOCK });
		expect(f.programmes.mock.calls[1].slice(1)).toEqual([2 * BLOCK, 3 * BLOCK]);
	});

	it('loads channels further down, then their programmes', async () => {
		const f = feed();
		const s = new GuideStore(f, first60);
		s.want({ from: 130, to: 138 }, { from: 0, to: BLOCK });
		expect(f.channels).toHaveBeenCalledWith(120, 60);
		expect(s.channelAt(130)).toBeUndefined();
		await settle();
		expect(s.channelAt(130)?.id).toBe('c130');
		expect(s.programmes('c130')).toHaveLength(1);
	});

	it('uses the seed without asking again', () => {
		const f = feed(3);
		const s = new GuideStore(f, {
			channels: [0, 1, 2].map(channel),
			total: 3,
			rows: [{ channel: channel(0), programmes: [programme('c0', 0, 10)] }],
			window: { from: 0, to: 2 * BLOCK }
		});
		s.want({ from: 0, to: 3 }, { from: 0, to: 2 * BLOCK });
		expect(f.programmes).not.toHaveBeenCalled();
		expect(s.programmes('c0')).toHaveLength(1);
	});

	it('refresh re-reads what is on screen', async () => {
		const f = feed();
		const s = new GuideStore(f, first60);
		s.want({ from: 0, to: 5 }, { from: 0, to: BLOCK });
		await settle();
		s.refresh();
		expect(f.programmes).toHaveBeenCalledTimes(2);
	});

	it('knows how far the listings around a time run unbroken', async () => {
		const s = new GuideStore(feed(), first60);
		expect(s.stretch(0, 0)).toBeNull();
		s.want({ from: 0, to: 5 }, { from: 0, to: 2 * BLOCK });
		s.want({ from: 0, to: 5 }, { from: 5 * BLOCK, to: 6 * BLOCK });
		await settle();
		expect(s.stretch(0, BLOCK + 1)).toEqual({ from: 0, to: 2 * BLOCK });
		expect(s.stretch(0, 5 * BLOCK)).toEqual({ from: 5 * BLOCK, to: 6 * BLOCK });
		s.fetch({ from: 0, to: 1 }, { from: 2 * BLOCK, to: 3 * BLOCK });
		await settle();
		expect(s.stretch(0, 0)).toEqual({ from: 0, to: 3 * BLOCK });
	});

	it('finds a folded channel by the row that stands for it', () => {
		const s = new GuideStore(feed(), {
			channels: [channel(0), { ...channel(1), alternates: ['sd'] }],
			total: 2
		});
		expect(s.indexOf('sd')).toBe(1);
		expect(s.indexOf('nope')).toBe(-1);
	});

	it('tries a failed tile again', async () => {
		const f = feed();
		f.programmes.mockRejectedValueOnce(new Error('down'));
		const s = new GuideStore(f, first60);
		s.want({ from: 0, to: 5 }, { from: 0, to: BLOCK });
		await settle();
		expect(s.failed).toBe(true);
		s.refresh();
		await settle();
		expect(s.failed).toBe(false);
		expect(s.programmes('c0')).toHaveLength(1);
	});
});

describe('replaceWindow', () => {
	it('drops what the window no longer has and keeps the rest', () => {
		const old = [programme('c', 0, 10), programme('c', 10, 20), programme('c', 20, 30)];
		const out = replaceWindow(old, [programme('c', 12, 20, 'new')], { from: 10, to: 20 });
		expect(out.map((p) => [p.start, p.title])).toEqual([
			[0, 'p'],
			[12, 'new'],
			[20, 'p']
		]);
	});
	it('does not double a programme that spans two windows', () => {
		const long = programme('c', 5, 25);
		expect(replaceWindow([long], [long], { from: 20, to: 30 })).toHaveLength(1);
	});
});
