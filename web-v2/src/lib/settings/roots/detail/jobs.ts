import type { Job, JobEvent } from '#lib/api/types.js';

export interface JobDeps {
	getJob: (id: string) => Promise<Job>;
	on: (cb: (e: JobEvent) => void) => () => void;
	every: (ms: number, fn: () => void) => () => void;
}

const DONE = new Set(['completed', 'failed']);

/** Resolves with the finished job. Listens on the event stream, checks once
 *  straight away (the job may finish before we subscribe) and polls slowly in
 *  case the stream is down. */
export function followJob(id: string, deps: JobDeps, pollMs = 4000): Promise<Job> {
	return new Promise((resolve, reject) => {
		let settled = false;
		const stops: (() => void)[] = [];
		const finish = (job: Job) => {
			if (settled) return;
			settled = true;
			stops.forEach((s) => s());
			resolve(job);
		};
		const check = () =>
			deps.getJob(id).then(
				(job) => {
					if (DONE.has(job.status)) finish(job);
				},
				(e) => {
					if (settled) return;
					settled = true;
					stops.forEach((s) => s());
					reject(e);
				}
			);
		stops.push(
			deps.on((e) => {
				if (e.job_id === id && DONE.has(e.status)) void check();
			})
		);
		stops.push(deps.every(pollMs, () => void check()));
		void check();
	});
}
