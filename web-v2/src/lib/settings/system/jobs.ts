import type { JobConcurrencyItem } from '#lib/api/ops.js';

export function groupJobs(
	jobs: JobConcurrencyItem[]
): { group: string; jobs: JobConcurrencyItem[] }[] {
	const groups = new Map<string, JobConcurrencyItem[]>();
	for (const j of jobs) groups.set(j.resource_group, [...(groups.get(j.resource_group) ?? []), j]);
	return [...groups].map(([group, list]) => ({ group, jobs: list }));
}

export const MIN_LIMIT = 1;
export const MAX_LIMIT = 32;

export type ParsedLimit = { ok: true; value: number } | { ok: false; error: string };

export function parseLimit(text: string): ParsedLimit {
	const t = text.trim();
	if (!/^\d+$/.test(t))
		return { ok: false, error: `Enter a whole number from ${MIN_LIMIT} to ${MAX_LIMIT}.` };
	const n = Number(t);
	if (n < MIN_LIMIT || n > MAX_LIMIT)
		return { ok: false, error: `Use a value from ${MIN_LIMIT} to ${MAX_LIMIT}.` };
	return { ok: true, value: n };
}

export function queueLine(j: Pick<JobConcurrencyItem, 'running' | 'pending'>): string {
	if (!j.running && !j.pending) return '';
	return `${j.running} running, ${j.pending} waiting`;
}

/** Setting a job back to its default stores an override equal to it, so compare values, not is_default. */
export function atDefault(j: Pick<JobConcurrencyItem, 'concurrency' | 'default'>): boolean {
	return j.concurrency === j.default;
}

export function limitHelp(j: Pick<JobConcurrencyItem, 'concurrency' | 'default'>): string {
	return atDefault(j) ? '' : `Default is ${j.default}`;
}
