import { describe, expect, it } from 'vitest';
import type { MediaRoot } from '#lib/api/types.js';
import { diff, formFromRoot, isDirty, validate, type RootForm } from './edit.js';

const root = {
	id: 'r',
	path: '/media/movies',
	name: 'Movies',
	media_type: 'movie',
	enabled: true,
	auto_add: true,
	max_concurrent_io: 1,
	scan_interval_seconds: null
} as MediaRoot;

const form = (p: Partial<RootForm> = {}): RootForm => ({ ...formFromRoot(root), ...p });

describe('diff', () => {
	it.each([
		[{}, {}],
		[{ name: ' Films ' }, { name: 'Films' }],
		[{ path: '/media/films' }, { path: '/media/films' }],
		[{ auto_add: false }, { auto_add: false }],
		[{ max_concurrent_io: '4' }, { max_concurrent_io: 4 }],
		[{ max_concurrent_io: 'x' }, {}],
		[{ scan_interval_seconds: '600' }, { scan_interval_seconds: 600 }],
		[{ scan_interval_seconds: '  ' }, {}]
	])('%o', (p, want) => expect(diff(root, form(p))).toEqual(want));

	it('sends 0 to clear an existing override', () => {
		const r = { ...root, scan_interval_seconds: 900 };
		expect(diff(r, { ...formFromRoot(r), scan_interval_seconds: '' })).toEqual({
			scan_interval_seconds: 0
		});
		expect(isDirty(r, formFromRoot(r))).toBe(false);
	});
});

describe('validate', () => {
	it.each([
		[{}, []],
		[{ path: ' ' }, ['path']],
		[{ max_concurrent_io: '0' }, ['max_concurrent_io']],
		[{ max_concurrent_io: '17' }, ['max_concurrent_io']],
		[{ max_concurrent_io: '2.5' }, ['max_concurrent_io']],
		[{ scan_interval_seconds: '59' }, ['scan_interval_seconds']],
		[{ scan_interval_seconds: '86401' }, ['scan_interval_seconds']],
		[{ scan_interval_seconds: '86400' }, []],
		[{ scan_interval_seconds: '' }, []]
	])('%o', (p, keys) => expect(Object.keys(validate(form(p)))).toEqual(keys));
});
