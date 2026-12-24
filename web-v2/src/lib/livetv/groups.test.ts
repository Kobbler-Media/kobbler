import { describe, expect, it } from 'vitest';
import { FAVOURITES, findGroups, iptvGroups, networkGroups } from './groups.js';
import type { GuideChannel } from './guide.js';

const g = (id: string, name: string, channel_count = 3, enabled = true) =>
	({ id, name, slug: `s-${id}`, channel_count, enabled }) as Parameters<
		typeof iptvGroups
	>[0][number];

describe('iptvGroups', () => {
	it('pins favourites first and drops empty or disabled groups', () => {
		const out = iptvGroups(
			[g('1', 'UK | Sports'), g('2', 'VOD', 0), g('3', 'News'), g('4', 'Adult', 9, false)],
			['3']
		);
		expect(out.map((x) => [x.label, x.value, x.pinned])).toEqual([
			['News', 's-3', true],
			['UK | Sports', 's-1', false]
		]);
	});
});

describe('networkGroups', () => {
	it('counts channels per network, biggest first', () => {
		const ch = (group: string | null) => ({ group }) as GuideChannel;
		expect(
			networkGroups([ch('ITV'), ch('BBC'), ch(null), ch('BBC')], 0).map((x) => [x.value, x.count])
		).toEqual([
			['BBC', 2],
			['ITV', 1]
		]);
	});
	it('offers the favourite channels first when there are any', () => {
		const out = networkGroups([{ group: 'BBC' } as GuideChannel], 3);
		expect(out.map((x) => [x.value, x.count])).toEqual([
			[FAVOURITES, 3],
			['BBC', 1]
		]);
	});
});

describe('findGroups', () => {
	const all = iptvGroups([g('1', 'UK | Sports'), g('2', 'US | Sports'), g('3', 'UK | News')], []);
	it.each([
		['', 3],
		['uk', 2],
		['sport uk', 1],
		['zzz', 0]
	])('"%s" finds %s', (q, n) => expect(findGroups(all, q)).toHaveLength(n));
});
