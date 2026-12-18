import { error } from '@sveltejs/kit';
import { getLivetvChannels } from '#lib/api/index.js';
import type { LivetvChannel } from '#lib/api/types.js';

export interface TunerPlay {
	channel: LivetvChannel;
	lineup: LivetvChannel[];
}

/** Every watchable channel in remote order, with what is on now: channel up and down walk this list. */
export async function loadLineup(): Promise<LivetvChannel[]> {
	return (await getLivetvChannels({ enabled: true, with_now: true, sort: 'lcn', limit: 500 }))
		.items;
}

export async function loadTuner(channelId: string): Promise<TunerPlay> {
	const lineup = await loadLineup();
	const channel = lineup.find((c) => c.id === channelId);
	if (!channel) error(404, 'That channel is not available.');
	return { channel, lineup };
}
