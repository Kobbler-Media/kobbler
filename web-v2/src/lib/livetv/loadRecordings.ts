import { getIptvEpgGrid, getIptvRecordings, getLivetvRecordings } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { forTunerProfiles } from './sources.js';
import { fromIptvRecording, fromTunerRecording, type RecRow } from './recordings.js';

/** Tuner and IPTV recordings as one list; tuner rows are left out for profiles the server refuses. */
export async function loadRecordings(): Promise<{ rows: RecRow[]; tuner: boolean }> {
	const [tuner, iptv] = await Promise.all([
		must(forTunerProfiles(() => getLivetvRecordings({ limit: 500 }).then((r) => r.items), null)),
		must(getIptvRecordings())
	]);
	const ids = [...new Set(iptv.map((r) => r.channel_id))];
	const names = new Map<string, string>();
	if (ids.length) {
		const now = new Date().toISOString();
		const grid = await must(
			getIptvEpgGrid({ from: now, to: now, channel_ids: ids.join(','), enabled_only: false })
		);
		for (const g of grid.grid) names.set(g.channel.id, g.channel.name);
	}
	return {
		rows: [
			...(tuner ?? []).map(fromTunerRecording),
			...iptv.map((r) => fromIptvRecording(r, (id) => names.get(id) ?? 'IPTV'))
		],
		tuner: tuner !== null
	};
}
