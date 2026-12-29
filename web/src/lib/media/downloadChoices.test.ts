import { describe, expect, it } from 'vitest';
import type { KobloadQualityProfile, MediaRoot } from '#lib/api/index.js';
import { profilesFor, rootsFor } from './downloadChoices.js';

const profile = (id: string, media_kind: string) => ({ id, media_kind }) as KobloadQualityProfile;
const root = (id: string, media_type: MediaRoot['media_type'], enabled = true) =>
	({ id, media_type, enabled }) as MediaRoot;
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('profilesFor', () => {
	const all = [profile('a', 'movie'), profile('b', 'tv'), profile('c', 'book')];
	it.each([
		['movie', ['a']],
		['tv', ['b']],
		['sport', ['b']]
	] as const)('%s', (kind, want) => expect(ids(profilesFor(all, kind))).toEqual(want));
});

describe('rootsFor', () => {
	const all = [
		root('a', 'movie'),
		root('off', 'movie', false),
		root('b', 'tv'),
		root('c', 'sport')
	];
	it.each([
		['movie', null, ['a']],
		['movie', 'off', ['a', 'off']],
		['tv', null, ['b']],
		['sport', null, ['c']]
	] as const)('%s, now in %s', (kind, current, want) =>
		expect(ids(rootsFor(all, kind, current))).toEqual(want)
	);
});
