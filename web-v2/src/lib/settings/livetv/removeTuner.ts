import { ApiError } from '#lib/api/client.js';
import { deleteLivetvTuner } from '#lib/api/livetv.js';
import type { LivetvTuner } from '#lib/api/types.js';
import { conflictText, parseRemoveConflict, tunerName } from './tuners.js';

/** Null once removed, or what would be lost with it: the API deletes the tuner's recordings when forced. */
export async function removeTuner(t: LivetvTuner, force = false): Promise<string | null> {
	try {
		await deleteLivetvTuner(t.id, force);
		return null;
	} catch (e) {
		if (!force && e instanceof ApiError && e.status === 409)
			return conflictText(tunerName(t), parseRemoveConflict(e.message));
		throw e;
	}
}
