import { describe, expect, it } from 'vitest';
import { moreSections } from './more.js';

const hrefs = (r: Parameters<typeof moreSections>[0]) =>
	moreSections(r).flatMap((s) => s.items.map((i) => i.href));

describe('moreSections', () => {
	it.each([
		[
			'admin',
			{ canManage: true, isAdmin: true, isKids: false },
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
			{ canManage: true, isAdmin: false, isKids: false },
			['/manage/downloads', '/manage/sort', '/profile'],
			['/manage/health', '/settings']
		],
		[
			'member',
			{ canManage: false, isAdmin: false, isKids: false },
			['/profile', '/calendar'],
			['/manage/downloads', '/manage/sort', '/manage/health', '/settings']
		],
		// Live TV answers 403 on a kids profile (crates/db/src/kids.rs).
		[
			'kids',
			{ canManage: false, isAdmin: false, isKids: true },
			['/watchlist', '/calendar'],
			['/settings', '/profile', '/manage/wanted', '/manage/sort', '/livetv', '/livetv/recordings']
		]
	] as const)('%s', (_, role, has, hasNot) => {
		const got = hrefs(role);
		for (const h of has) expect(got).toContain(h);
		for (const h of hasNot) expect(got).not.toContain(h);
	});
});
