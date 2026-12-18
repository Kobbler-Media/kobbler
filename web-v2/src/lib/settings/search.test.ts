import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));

const { settingHref, settingPlace } = await import('./search.js');

describe('settings search hits', () => {
	it.each([
		['/settings/playback?find=hw_encoder', '/settings/playback?find=hw_encoder'],
		['/profile?find=security', '/profile?find=security'],
		['/settings/server', '/settings/server']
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
