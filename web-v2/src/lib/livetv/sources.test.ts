import { describe, expect, it, vi } from 'vitest';
import { forTunerProfiles } from './sources.js';

describe('forTunerProfiles', () => {
	it.each([
		['admin', true],
		['contributor', true],
		['viewer', false],
		[undefined, false]
	] as const)('role %s calls the tuner API: %s', async (role, calls) => {
		const run = vi.fn(async () => 3);
		expect(await forTunerProfiles(run, 0, async () => role)).toBe(calls ? 3 : 0);
		expect(run).toHaveBeenCalledTimes(calls ? 1 : 0);
	});
	it('rethrows failures for tuner profiles', async () => {
		await expect(
			forTunerProfiles(
				() => Promise.reject(new Error('x')),
				0,
				async () => 'admin'
			)
		).rejects.toThrow('x');
	});
});
