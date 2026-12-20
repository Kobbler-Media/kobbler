import { describe, expect, it } from 'vitest';
import { quickJumps, recentsIn } from './start.js';

describe('quickJumps', () => {
	it.each([
		['kids', { canManage: false, isAdmin: false }, true, ['/movies'], ['/livetv', '/settings']],
		['member', { canManage: false, isAdmin: false }, false, ['/livetv'], ['/manage/downloads']],
		['manager', { canManage: true, isAdmin: false }, false, ['/manage/downloads'], ['/settings']],
		['admin', { canManage: true, isAdmin: true }, false, ['/settings'], []]
	] as const)('%s', (_, access, kids, has, hasNot) => {
		const got: string[] = quickJumps(access, kids).map((j) => j.href);
		for (const h of has) expect(got).toContain(h);
		for (const h of hasNot) expect(got).not.toContain(h);
	});
});

describe('recentsIn', () => {
	const list = [
		['movie:1', 'Movie'],
		['book:1', 'Book'],
		['book:2', 'Audiobook'],
		['author:1', 'Author'],
		['setting:1', 'Setting'],
		['find:movie:tmdb:1', 'Movie']
	].map(([key, kind]) => ({ key, kind, title: key, href: '/' + key }));
	it.each([
		['all', list.map((i) => i.key)],
		['movies', ['movie:1']],
		['books', ['book:1']],
		['audiobooks', ['book:2']],
		['people', ['author:1']],
		['settings', ['setting:1']],
		['find', []]
	] as const)('%s', (scope, want) => {
		expect(recentsIn(list, scope).map((i) => i.key)).toEqual(want);
	});
});
