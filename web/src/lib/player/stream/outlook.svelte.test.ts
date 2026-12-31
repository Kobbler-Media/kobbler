// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { StreamAsk, StreamOutlook as Outlook } from './outlook.svelte.js';

const made = vi.hoisted(() => ({ hrefs: [] as string[], options: [] as object[], says: 'ready' }));
vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
vi.mock('./target.js', () => ({ targetFor: (req: { id: string }) => req.id }));
vi.mock('./create.js', () => ({
	streamSource: (id: string) => {
		made.hrefs.push(id);
		return { options: made.options, prepare: async () => made.says };
	}
}));
const { StreamOutlook } = await import('./outlook.svelte.js');

let stop = () => {};
beforeEach(() => Object.assign(made, { hrefs: [], options: [{}], says: 'ready' }));
afterEach(() => stop());

const settle = () => new Promise((r) => setTimeout(r));

function watch(first: StreamAsk) {
	let ask = $state.raw<StreamAsk>(first);
	let outlook!: Outlook;
	stop = $effect.root(() => void (outlook = new StreamOutlook(() => ask)));
	return {
		outlook,
		async become(next: StreamAsk) {
			ask = next;
			await settle();
		}
	};
}
async function found(o: Outlook) {
	await settle();
	await vi.waitFor(() => expect(o.state).not.toBe('finding'));
}

it.each([
	['the page has fresh data', '/play/episode/a?debrid=1&from=0'],
	['only the place to start from changed', '/play/episode/a?debrid=1']
])('keeps what it found when %s', async (_, href) => {
	const w = watch({ href: '/play/episode/a?debrid=1&from=0', title: { title: 'A' } as never });
	await found(w.outlook);
	await w.become({ href, title: { title: 'A' } as never });
	expect(w.outlook.state).toBe('ready');
	expect(made.hrefs).toEqual(['a']);
});

it('searches again when something else plays', async () => {
	const w = watch({ href: '/play/episode/a?debrid=1' });
	await found(w.outlook);
	await w.become({ href: '/play/episode/b?debrid=1' });
	expect(made.hrefs).toEqual(['a', 'b']);
});

it.each([
	['every stream was reported bad', 'none', [{}], true],
	['there is nothing to list', 'none', [], false],
	['the search failed, so it can be tried again', 'failed', [], true]
])('says whether there is a list to open when %s', async (_, says, options, want) => {
	Object.assign(made, { says, options });
	const w = watch({ href: '/play/movie/a?debrid=1' });
	expect(w.outlook.listed).toBe(true);
	await found(w.outlook);
	expect(w.outlook.listed).toBe(want);
});
