import { getLivetvSeriesRules } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { loadRecordings } from '#lib/livetv/loadRecordings.js';
import { forTunerProfiles } from '#lib/livetv/sources.js';

export async function load() {
	const [recs, rules] = await Promise.all([
		loadRecordings(),
		must(forTunerProfiles(() => getLivetvSeriesRules().then((r) => r.items), []))
	]);
	return { ...recs, rules };
}
