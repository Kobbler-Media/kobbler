import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { deleteLivetvTuner } from '#lib/api/livetv.js';
import type { LivetvTuner } from '#lib/api/types.js';
import { removeTuner } from './removeTuner.js';

vi.mock('#lib/api/livetv.js', () => ({ deleteLivetvTuner: vi.fn() }));
const del = vi.mocked(deleteLivetvTuner);
const tuner = { id: 't1', friendly_name: 'Den' } as LivetvTuner;
const conflict = new ApiError(409, '2 recording(s) on this tuner would be deleted.');

describe('removeTuner', () => {
	it('does not force unless told to', async () => {
		del.mockResolvedValueOnce();
		expect(await removeTuner(tuner)).toBeNull();
		expect(del).toHaveBeenLastCalledWith('t1', false);
	});

	it('returns what would be lost instead of deleting recordings', async () => {
		del.mockRejectedValueOnce(conflict);
		expect(await removeTuner(tuner)).toBe(
			'2 recordings made on Den would be deleted along with their video files.'
		);
	});

	it.each([
		['a forced refusal', true, conflict],
		['any other failure', false, new ApiError(500, 'boom')]
	])('throws on %s', async (_, force, error) => {
		del.mockRejectedValueOnce(error);
		await expect(removeTuner(tuner, force)).rejects.toBe(error);
	});
});
