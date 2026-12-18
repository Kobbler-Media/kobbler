import { describe, expect, it } from 'vitest';
import { findTarget, GROUPS } from './groups.js';

describe('findTarget', () => {
	it.each([
		['config key, basic', 'public_url', 'server', 'public_url', false],
		['config key, advanced', 'meili_url', 'search', 'meili_url', true],
		['field label', 'Kobo store', 'devices', 'kobo_mode', false],
		['label, any case', 'receiver APP id', 'playback', 'cast_receiver_app_id', false],
		['section id', 'transcoding', 'playback', 'section-transcoding', false],
		['section in the Advanced view', 'jobs', 'server', 'section-jobs', true],
		['section title', 'Book and audiobook tools', 'audio', 'section-tools', false],
		['v1 page name', 'Kobo Proxy', 'devices', 'section-kobo', false],
		['v1 page name', 'Migration', 'downloads', 'section-migration', false],
		['palette page label', 'Streaming services', 'library', 'section-discoverServices', false],
		['old group label', 'Audio & Speech Settings', 'audio', '', false],
		['group id', 'livetv', 'livetv', '', false]
	])('%s: %s', (_n, q, group, anchor, advanced) => {
		const t = findTarget(q);
		expect(t && { group: t.group.id, anchor: t.anchor, advanced: t.advanced }).toEqual({
			group,
			anchor,
			advanced
		});
	});

	it.each(['', '   ', 'no such thing'])('misses %j', (q) => {
		expect(findTarget(q)).toBeUndefined();
	});
});

describe('groups', () => {
	it('leave the profile to the profile page', () => {
		expect(GROUPS.map((g) => g.id)).not.toContain('profile');
	});
});
