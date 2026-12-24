import { error } from '@sveltejs/kit';
import type { Source } from '../guide.js';
import { loadIptvRows, loadTunerRows, rowOf, type LiveRow } from './liveRows.js';

export interface LivePlay {
	source: Source;
	channel: LiveRow;
	/** Channel up and down walk these, in the guide's order. */
	rows: LiveRow[];
}

export async function loadLiveChannel(source: Source, id: string): Promise<LivePlay> {
	const rows = await (source === 'tuner' ? loadTunerRows() : loadIptvRows(id));
	const channel = rowOf(rows, id);
	if (!channel) error(404, 'That channel is not available.');
	return { source, channel, rows };
}
