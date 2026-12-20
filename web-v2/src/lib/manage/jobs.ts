import type { Job, JobEvent } from '#lib/api/types.js';
import type { Tone } from '@koblibs/ui';
import { ago } from './time.js';

export const JOBS_PAGE = 30;

const LABELS: Record<string, string> = { hardcover_pull: 'Hardcover reading sync' };
const WORDS: Record<string, string> = {
	livetv: 'Live TV',
	iptv: 'IPTV',
	epg: 'guide',
	tts: 'read-aloud',
	nfo: 'NFO'
};

const sentence = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
// Server descriptions sometimes spell the job type out ("livetv guide sync").
const words = (s: string) => s.replace(/\b(livetv|iptv|epg)\b/gi, (w) => WORDS[w.toLowerCase()]);

export function jobTypeLabel(t: string): string {
	return (
		LABELS[t] ??
		sentence(
			t
				.split('_')
				.map((w) => WORDS[w] ?? w)
				.join(' ')
		)
	);
}

export function jobTitle(j: Pick<Job, 'display' | 'description' | 'job_type'>): string {
	return (
		j.display?.title || (j.description ? sentence(words(j.description)) : jobTypeLabel(j.job_type))
	);
}

/** The job type under the title, unless the title already says it. */
export function jobTypeNote(j: Pick<Job, 'display' | 'description' | 'job_type'>): string | null {
	const type = jobTypeLabel(j.job_type);
	const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
	const title = jobTitle(j);
	return plain(title) === plain(type) || plain(title) === plain(j.job_type) ? null : type;
}

export const isActive = (s: string) => s === 'pending' || s === 'running';

export function jobPill(status: string, progress?: number | null): { label: string; tone: Tone } {
	switch (status) {
		case 'running':
			return { label: progress ? `Running ${Math.round(progress)}%` : 'Running', tone: 'busy' };
		case 'pending':
			return { label: 'Waiting', tone: 'quiet' };
		case 'completed':
			return { label: 'Done', tone: 'ok' };
		case 'cancelled':
			return { label: 'Cancelled', tone: 'quiet' };
		default:
			return { label: 'Failed', tone: 'bad' };
	}
}

/** One line from a result object: "12/40 processed · 2 errors". */
export function resultSummary(r: Record<string, unknown> | null): string {
	if (!r) return '';
	const n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : null);
	const parts: string[] = [];
	const p = n('processed');
	const t = n('total');
	if (p != null) parts.push(t != null ? `${p}/${t} processed` : `${p} processed`);
	const e = n('errors');
	if (e) parts.push(`${e} error${e === 1 ? '' : 's'}`);
	const s = n('skipped');
	if (s) parts.push(`${s} skipped`);
	return parts.join(' · ');
}

/** Folds SSE job events into the visible page. New jobs only join page one
 *  (offset 0) and only when they pass the page's filters. */
export function applyJobEvents(
	jobs: Job[],
	events: JobEvent[],
	opts: { status?: string; routine: boolean; firstPage: boolean }
): Job[] {
	let out = jobs;
	for (const e of events) {
		const i = out.findIndex((j) => j.id === e.job_id);
		if (i >= 0) {
			const prev = out[i];
			const merged: Job = {
				...prev,
				status: e.status as Job['status'],
				progress: e.progress,
				error: e.error,
				scheduled: e.scheduled ?? prev.scheduled,
				description: e.description ?? prev.description,
				display: e.display ?? prev.display,
				result: e.result ?? prev.result,
				completed_at:
					e.status === 'completed' || e.status === 'failed'
						? (prev.completed_at ?? new Date().toISOString())
						: prev.completed_at
			};
			out = [...out.slice(0, i), merged, ...out.slice(i + 1)];
			continue;
		}
		if (!opts.firstPage) continue;
		if (opts.status && opts.status !== e.status) continue;
		if (!opts.routine && e.scheduled) continue;
		out = [
			{
				id: e.job_id,
				job_type: e.job_type,
				status: e.status as Job['status'],
				payload: {},
				result: e.result,
				error: e.error,
				progress: e.progress,
				created_at: e.created_at,
				started_at: e.status === 'running' ? e.created_at : null,
				completed_at: null,
				description: e.description,
				entity_type: e.entity_type,
				entity_id: e.entity_id,
				display: e.display,
				scheduled: e.scheduled ?? false
			},
			...out
		];
	}
	return out;
}

/** Adds an older page. Jobs that started meanwhile push some of it down, so repeats are dropped. */
export function mergeJobs(jobs: Job[], older: Job[]): Job[] {
	const have = new Set(jobs.map((j) => j.id));
	return [...jobs, ...older.filter((j) => !have.has(j.id))];
}

export interface JobGroup {
	key: string;
	label: string;
	jobs: Job[];
	done: number;
	failed: number;
	status: string;
}

const family = (t: string) => (t.startsWith('media_') ? t.slice(6) : t);

/** A download of N files fans out into ~4N pipeline jobs; group them by entity
 *  and job family so the list reads as one row per thing being worked on. */
export function groupJobs(jobs: Job[]): JobGroup[] {
	const map = new Map<string, Job[]>();
	for (const j of jobs) {
		const key = `${j.entity_type ?? ''}|${j.entity_id ?? j.id}|${family(j.job_type)}`;
		const g = map.get(key);
		if (g) g.push(j);
		else map.set(key, [j]);
	}
	return [...map.entries()].map(([key, js]) => {
		const done = js.filter((j) => j.status === 'completed' || j.status === 'failed').length;
		const failed = js.filter((j) => j.status === 'failed').length;
		const status = js.some((j) => isActive(j.status)) ? 'running' : failed ? 'failed' : 'completed';
		const first = js[0];
		const shared = js.every((j) => j.description && j.description === first.description);
		const label =
			js.length === 1
				? jobTitle(first)
				: first.display?.title || (shared ? jobTitle(first) : jobTypeLabel(family(first.job_type)));
		return { key, label, jobs: js, done, failed, status };
	});
}

/** How far a row of jobs is: its own progress, or the mean of its steps; null when nothing reports any. */
export function groupProgress(g: Pick<JobGroup, 'jobs'>): number | null {
	const known = g.jobs.map((j) => j.progress ?? 0);
	const sum = known.reduce((a, b) => a + b, 0);
	return sum ? Math.round(sum / known.length) : null;
}

/** The line under a group's name: what it is about, or how many steps it has. */
export function groupNote(g: Pick<JobGroup, 'jobs'>): string {
	const first = g.jobs[0];
	if (g.jobs.length > 1) return `${jobTypeLabel(family(first.job_type))} · ${g.jobs.length} steps`;
	const since = first.started_at ?? first.created_at;
	return [first.display?.subtitle, jobTypeNote(first), ago(since)].filter(Boolean).join(' · ');
}
