import { describe, expect, it } from 'vitest';
import { findTarget, GROUPS } from './groups.js';

describe('findTarget', () => {
	it.each([
		['config key', 'public_url', 'server', 'server', 'public_url'],
		['config key left out of the short view', 'meili_url', 'search', 'search', 'meili_url'],
		['field label', 'Kobo store', 'devices', 'kobo', 'kobo_mode'],
		['label, any case', 'receiver APP id', 'playback', 'cast', 'cast_receiver_app_id'],
		['section id', 'transcoding', 'playback', 'transcoding', undefined],
		['section title', 'Book and audiobook tools', 'audio', 'tools', undefined],
		['v1 page name', 'Kobo Proxy', 'devices', 'kobo', undefined],
		['v1 page name', 'Migration', 'downloads', 'migration', undefined],
		['palette page label', 'Streaming services', 'library', 'discoverServices', undefined],
		['old group label', 'Audio & Speech Settings', 'audio', undefined, undefined],
		['group id', 'livetv', 'livetv', undefined, undefined]
	])('%s: %s', (_n, q, group, section, field) => {
		const t = findTarget(q);
		expect([t?.group.id, t?.section?.id, t?.field?.key]).toEqual([group, section, field]);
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
