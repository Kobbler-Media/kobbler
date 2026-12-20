import { describe, expect, it } from 'vitest';
import { CATALOG } from './fields.js';
import { findSettings } from './find.js';

const top = (q: string) => {
	const [g] = findSettings(CATALOG.groups, q);
	return g && [g.group.id, g.sections[0].section.id, g.sections[0].fields[0]?.key];
};

describe('findSettings', () => {
	it.each([
		['label, half typed', 'hardw', ['playback', 'transcoding', 'hw_encoder']],
		['config key', 'hw_encoder', ['playback', 'transcoding', 'hw_encoder']],
		['an option', 'nvenc', ['playback', 'transcoding', 'hw_encoder']],
		['a synonym', 'chromecast', ['playback', 'cast', 'cast_receiver_app_id']],
		['a synonym of something with no plain field', 'hdhomerun', ['livetv', 'tuners', undefined]],
		['two words in any order', 'size cache', ['playback', 'debrid', 'debrid_cache_max_bytes']],
		['a typo', 'chromcast', ['playback', 'cast', 'cast_receiver_app_id']],
		['a personal setting', 'password', ['profile', 'security', undefined]]
	])('%s: %s', (_n, q, want) => expect(top(q)).toEqual(want));

	it.each(['', '  ', 'zzzzzz'])('finds nothing for %j', (q) =>
		expect(findSettings(CATALOG.groups, q)).toEqual([])
	);

	it('needs every word', () => {
		for (const g of findSettings(CATALOG.groups, 'kobload key'))
			for (const s of g.sections) for (const f of s.fields) expect(f.key).toBe('kobload_api_key');
	});

	it('shows every setting of a section found by name', () => {
		const g = findSettings(CATALOG.groups, 'streaming cache');
		expect(g[0].sections[0].fields.map((f) => f.key).sort()).toEqual(
			CATALOG.groups
				.flatMap((x) => x.sections)
				.find((s) => s.id === 'debrid')!
				.fields!.map((f) => f.key)
				.sort()
		);
	});
});
