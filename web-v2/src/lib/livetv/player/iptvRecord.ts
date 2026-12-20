import { getIptvEpgGrid, recordFromEpg } from '#lib/api/iptv.js';
import { fromIptv, nowAndNext, type GuideProgramme } from '../guide.js';

const HOUR = 3_600_000;

/** Records what the channel is showing. Null when its guide has nothing for this moment. */
export async function recordIptvNow(
	channelId: string,
	now = Date.now()
): Promise<GuideProgramme | null> {
	const { grid } = await getIptvEpgGrid({
		from: new Date(now - 12 * HOUR).toISOString(),
		to: new Date(now + HOUR).toISOString(),
		channel_ids: channelId,
		enabled_only: false
	});
	const on = nowAndNext(fromIptv(grid)[0]?.programmes ?? [], now).now;
	if (on) await recordFromEpg({ epg_id: on.id });
	return on ?? null;
}
