import { getLivetvLeases } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { loadRecordings } from '#lib/livetv/loadRecordings.js';
import { forTunerProfiles } from '#lib/livetv/sources.js';

export async function load() {
	const [recs, leases] = await Promise.all([
		loadRecordings(),
		must(forTunerProfiles(() => getLivetvLeases(), null))
	]);
	return { ...recs, leases };
}
