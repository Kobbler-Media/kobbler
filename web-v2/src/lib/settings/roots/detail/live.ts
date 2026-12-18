import { getJob } from '#lib/api/ops.js';
import type { JobEvent } from '#lib/api/types.js';
import { off, on } from '#lib/state/events.svelte.js';
import { followJob } from './jobs.js';

export function followLiveJob(id: string) {
	return followJob(id, {
		getJob,
		on: (cb) => {
			const fn = on('job', (e: JobEvent) => cb(e));
			return () => off('job', fn);
		},
		every: (ms, fn) => {
			const t = setInterval(fn, ms);
			return () => clearInterval(t);
		}
	});
}
