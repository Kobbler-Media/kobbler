import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeCopy, removeRecording } from './removeRecording.js';
import type { RecRow } from './recordings.js';

const calls: string[] = [];
vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
	calls.push(`${init?.method ?? 'GET'} ${url}`);
	return new Response(null, { status: 204 });
});
afterEach(() => (calls.length = 0));

const rec = (over: Partial<RecRow>) =>
	({
		id: 'r1',
		title: 'News',
		channel: 'ABC',
		source: 'tuner',
		status: 'completed',
		...over
	}) as RecRow;

describe('removeRecording', () => {
	it.each([
		[
			'stops a live tuner capture',
			rec({ status: 'recording' }),
			'POST /api/v1/admin/livetv/recordings/r1/stop',
			'Stop recording'
		],
		[
			'deletes a finished tuner recording',
			rec({}),
			'DELETE /api/v1/admin/livetv/recordings/r1',
			'Delete recording'
		],
		[
			'cancels a queued tuner recording',
			rec({ status: 'scheduled' }),
			'DELETE /api/v1/admin/livetv/recordings/r1',
			'Cancel recording'
		],
		[
			'deletes an IPTV recording',
			rec({ source: 'iptv' }),
			'DELETE /api/v1/admin/iptv/recordings/r1',
			'Delete recording'
		],
		[
			'deletes a live IPTV recording, there is no stop',
			rec({ source: 'iptv', status: 'recording' }),
			'DELETE /api/v1/admin/iptv/recordings/r1',
			'Delete recording'
		]
	])('%s', async (_, r, call, label) => {
		await removeRecording(r);
		expect(calls).toEqual([call]);
		expect(removeCopy(r).confirmLabel).toBe(label);
	});
});
