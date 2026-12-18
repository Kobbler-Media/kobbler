import { getJob } from '#lib/api/ops.js';
import type { Job, JobEvent } from '#lib/api/types.js';
import { off, offReconnect, on, onReconnect } from '#lib/state/events.svelte.js';
import { jobOutcome } from './castSuggest.js';

/** Resolves with the job once it has ended, following it over the event stream
 *  and checking it again after a reconnect, when its end may have been missed. */
export function waitForJob(jobId: string): { done: Promise<Job>; cancel: () => void } {
	let stop = () => {};
	const done = new Promise<Job>((resolve, reject) => {
		const check = async () => {
			try {
				const job = await getJob(jobId);
				if (jobOutcome(job.status) === 'waiting') return;
				stop();
				resolve(job);
			} catch (e) {
				stop();
				reject(e);
			}
		};
		const onJob = (e: JobEvent) => {
			if (e.job_id === jobId && jobOutcome(e.status) !== 'waiting') void check();
		};
		const reconnected = () => void check();
		on('job', onJob);
		onReconnect(reconnected);
		stop = () => {
			off('job', onJob);
			offReconnect(reconnected);
		};
		void check();
	});
	return { done, cancel: () => stop() };
}
