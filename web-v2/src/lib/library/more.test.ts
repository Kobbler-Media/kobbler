import { describe, expect, it } from 'vitest';
import { DEFAULT_MENU, shownIds } from '#lib/shell/menu.js';
import { moreSections } from './more.js';

const all = shownIds(DEFAULT_MENU);

const hrefs = (r: Parameters<typeof moreSections>[0]) =>
	moreSections(r).flatMap((s) => s.items.map((i) => i.href));

describe('moreSections', () => {
	it('lists nothing twice', () => {
		const got = hrefs({ canManage: true, isAdmin: true, isKids: false, on: all });
		expect(new Set(got).size).toBe(got.length);
	});

	it.each([
		[
			'admin',
			{ canManage: true, isAdmin: true, isKids: false, on: all },
			[
				'/manage/downloads',
				'/manage/sort',
				'/manage/health',
				'/settings',
				'/watchlist',
				'/livetv/recordings'
			],
			[]
		],
		// Settings is admin-only (settings/+layout.ts sends everyone else home), so nobody else gets a link to it.
		[
			'contributor',
			{ canManage: true, isAdmin: false, isKids: false, on: all },
			['/manage/downloads', '/manage/sort', '/profile'],
			['/manage/health', '/settings']
		],
		[
			'member',
			{ canManage: false, isAdmin: false, isKids: false, on: all },
			['/profile', '/calendar', '/manage/activity'],
			['/manage/downloads', '/manage/sort', '/manage/health', '/settings']
		],
		[
			'kids',
			{
				canManage: false,
				isAdmin: false,
				isKids: true,
				on: new Set(['movies', 'watchlist', 'calendar'])
			},
			['/watchlist', '/calendar'],
			[
				'/settings',
				'/profile',
				'/manage/wanted',
				'/manage/sort',
				'/manage/activity',
				'/livetv',
				'/livetv/recordings'
			]
		],
		[
			'someone without live television or a watchlist',
			{ canManage: false, isAdmin: false, isKids: false, on: new Set(['movies']) },
			['/profile'],
			['/livetv/recordings', '/watchlist', '/calendar']
		]
	] as const)('%s', (_, role, has, hasNot) => {
		const got = hrefs(role);
		for (const h of has) expect(got).toContain(h);
		for (const h of hasNot) expect(got).not.toContain(h);
	});
});
