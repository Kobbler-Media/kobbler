import {
	getChatStatus,
	getDevSnapshotStatus,
	getJobCounts,
	getNasHealth,
	getPlaybackReports,
	getProxyLogs,
	getSearchStatus,
	getVisionHealth
} from '#lib/api/index.js';
import { maybe, must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';
import { parseProxyFilter } from '#lib/manage/diff.js';
import { settle } from '#lib/manage/settle.js';

export async function load({ url }) {
	await gate('admin');
	const p = url.searchParams;
	const tab = p.get('tab');
	if (tab === 'playback')
		return { tab, reports: (await must(getPlaybackReports(200))).items } as const;
	if (tab === 'proxy') {
		const filter = p.get('q') ?? '';
		const alerts = p.get('alerts') === '1';
		const query = { limit: 50, ...parseProxyFilter(filter), has_alert: alerts || undefined };
		return { tab, proxy: await must(getProxyLogs(query)), query, filter, alerts } as const;
	}
	// One failing probe must not blank the whole page; each tile shows its own error.
	const [search, nas, vision, chat, jobs, dev] = await Promise.all([
		settle(getSearchStatus()),
		settle(getNasHealth()),
		settle(getVisionHealth()),
		settle(getChatStatus()),
		must(getJobCounts()),
		settle(maybe(getDevSnapshotStatus()))
	]);
	return { tab: 'status', search, nas, vision, chat, jobs, dev } as const;
}
