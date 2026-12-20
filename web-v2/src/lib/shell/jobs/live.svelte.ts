import { errorText } from '@koblibs/ui';
import { cancelJob, getJobs } from '#lib/api/index.js';
import type { Job, JobEvent } from '#lib/api/types.js';
import { applyJobEvents, groupJobs, isActive, type JobGroup } from '#lib/manage/jobs.js';
import { off, offReconnect, on, onReconnect } from '#lib/state/events.svelte.js';

const SHOWN = 40;

/** Jobs running or waiting now, kept current by the event stream. */
export class LiveJobs {
	#jobs = $state.raw<Job[]>([]);
	ready = $state(false);
	error = $state('');
	cancelling = $state<string[]>([]);

	running = $derived(groupJobs(this.#jobs.filter((j) => j.status === 'running')));
	waiting = $derived(groupJobs(this.#jobs.filter((j) => j.status === 'pending')));

	listen(): () => void {
		const buffer: JobEvent[] = [];
		let timer: ReturnType<typeof setTimeout> | undefined;
		const flush = () => {
			timer = undefined;
			this.#jobs = applyJobEvents(this.#jobs, buffer.splice(0), {
				routine: false,
				firstPage: true
			}).filter((j) => isActive(j.status));
		};
		const onJob = (e: JobEvent) => {
			buffer.push(e);
			timer ??= setTimeout(flush, 250);
		};
		const refresh = () => void this.load();
		on('job', onJob);
		on('jobs_resync', refresh);
		const resync = onReconnect(refresh);
		refresh();
		return () => {
			off('job', onJob);
			off('jobs_resync', refresh);
			offReconnect(resync);
			clearTimeout(timer);
		};
	}

	async load() {
		try {
			const [running, waiting] = await Promise.all(
				(['running', 'pending'] as const).map((status) =>
					getJobs({ status, limit: SHOWN, exclude_routine: true })
				)
			);
			this.#jobs = [...running.jobs, ...waiting.jobs];
			this.error = '';
		} catch (e) {
			this.error = errorText(e, 'Could not load the jobs');
		} finally {
			this.ready = true;
		}
	}

	/** A row can stand for several steps of one thing; cancelling it stops them all. */
	async cancel(g: JobGroup) {
		this.cancelling = [...this.cancelling, g.key];
		this.error = '';
		const ids = new Set(g.jobs.map((j) => j.id));
		const results = await Promise.allSettled([...ids].map((id) => cancelJob(id)));
		const bad = results.find((r) => r.status === 'rejected');
		if (bad) this.error = errorText(bad.reason, 'Could not cancel it');
		await this.load();
		this.cancelling = this.cancelling.filter((k) => k !== g.key);
	}
}
