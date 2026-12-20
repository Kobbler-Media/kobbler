import type { JobConcurrencyItem } from '#lib/api/ops.js';

/** Setting a job back to its default stores an override equal to it, so compare values, not is_default. */
export function atDefault(j: Pick<JobConcurrencyItem, 'concurrency' | 'default'>): boolean {
	return j.concurrency === j.default;
}

export function jobHelp(
	j: Pick<JobConcurrencyItem, 'running' | 'pending' | 'concurrency' | 'default'>
): string {
	return [
		j.running || j.pending ? `${j.running} running, ${j.pending} waiting` : '',
		atDefault(j) ? '' : `Default is ${j.default}`
	]
		.filter(Boolean)
		.join(' · ');
}
