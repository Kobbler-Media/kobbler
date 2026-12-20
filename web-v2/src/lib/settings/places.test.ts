import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { settingHref, settingPlace } = await import('./places.js');
const { PROFILE } = await import('./groups.js');
const { profilePage } = await import('#lib/profile/pages.js');

describe('settings search hits', () => {
	it.each([
		['/settings/playback?find=hw_encoder', '/settings/playback/transcoding?find=hw_encoder'],
		['/settings/playback?find=transcoding', '/settings/playback/transcoding'],
		['/settings/server', '/settings/server'],
		['/profile?find=security', '/profile/security'],
		['/profile', '/profile']
	])('%s opens %s', (path, href) => expect(settingHref({ path })).toBe(href));

	it.each([
		[
			{ kind: 'field', group_label: 'Playback', section_title: 'Converting video' },
			'Playback · Converting video'
		],
		[{ kind: 'section', group_label: 'Playback', section_title: 'Converting video' }, 'Playback'],
		[{ kind: 'group', group_label: 'Playback', section_title: null }, 'Settings']
	] as const)('%o lives in %s', (h, place) => expect(settingPlace(h)).toBe(place));
});

describe('profile entries', () => {
	it.each(PROFILE.sections.filter((s) => !['you', 'look'].includes(s.id)).map((s) => s.id))(
		'%s has a page of its own',
		(id) => expect(profilePage(id)).not.toBe('/profile')
	);
});
