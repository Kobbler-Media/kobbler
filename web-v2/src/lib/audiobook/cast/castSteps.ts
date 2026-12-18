import type { BookCast, BookCastRender, JobEvent } from '#lib/api/types.js';
import { voiceSteps } from './castReview.js';

export type StepId = 'analyse' | 'speakers' | 'voices' | 'render';
export type View = StepId | 'characters' | 'lines';
export type StepStatus = 'done' | 'todo' | 'working' | 'locked';

export interface CastStep {
	id: StepId;
	title: string;
	detail: string;
	status: StepStatus;
}

const ANALYSING = new Set(['chapters', 'bible', 'voices']);

export function isAnalysing(cast: BookCast): boolean {
	return ANALYSING.has(cast.state);
}

/** Work the server does in the background, which the page follows until it ends. */
export function isWorking(cast: BookCast): boolean {
	return isAnalysing(cast) || cast.state === 'rendering' || cast.approving !== null;
}

export function toSort(cast: BookCast): number {
	return cast.unattached.length + cast.unresolved;
}

export function renderTodo(render: BookCastRender): number {
	return render.chapters.stale + render.chapters.missing;
}

function chapters(n: number): string {
	return n === 1 ? '1 chapter' : `${n} chapters`;
}

export function castSteps(cast: BookCast): CastStep[] {
	const locked = isAnalysing(cast);
	const rendering = cast.state === 'rendering';
	const voices = voiceSteps(cast.characters);
	const approved = voices.filter((v) => v.approved).length;
	const sort = toSort(cast);
	const r = cast.render;
	const todo = renderTodo(r);
	const upToDate = r.audiobook !== null && todo === 0;
	const after = 'After analysis';
	return [
		{
			id: 'analyse',
			title: 'Analysis',
			detail: locked ? `${cast.chapters.done}/${cast.chapters.total} chapters` : 'Done',
			status: locked ? 'working' : 'done'
		},
		{
			id: 'speakers',
			title: 'Speakers',
			detail: locked ? after : sort > 0 ? `${sort} to sort` : 'All sorted',
			status: locked ? 'locked' : sort > 0 ? 'todo' : 'done'
		},
		{
			id: 'voices',
			title: 'Voices',
			detail: locked ? after : `${approved}/${voices.length} approved`,
			status: locked
				? 'locked'
				: cast.approving
					? 'working'
					: approved < voices.length
						? 'todo'
						: 'done'
		},
		{
			id: 'render',
			title: 'Render',
			detail: locked
				? after
				: rendering
					? `Rendering ${r.chapters.done}/${r.chapters.total}`
					: upToDate
						? 'Up to date'
						: r.audiobook
							? `${chapters(todo)} to update`
							: 'Not rendered yet',
			status: locked ? 'locked' : rendering ? 'working' : upToDate ? 'done' : 'todo'
		}
	];
}

/** The view the user picked, unless analysis has locked it; else the first step not done. */
export function pickView(steps: CastStep[], chosen: View | null): View {
	const lockedChoice = steps.some((s) => s.id === chosen && s.status === 'locked');
	const analysing = steps[0]?.status === 'working';
	const extraWhileAnalysing = analysing && (chosen === 'characters' || chosen === 'lines');
	if (chosen && !lockedChoice && !extraWhileAnalysing) return chosen;
	return steps.find((s) => s.status !== 'done')?.id ?? 'render';
}

/** Why rendered chapters are stale: per voice, how many chapters it changed. */
export function staleVoices(render: BookCastRender): [string, number][] {
	const counts = new Map<string, number>();
	for (const s of render.stale) {
		for (const v of s.voices) {
			const name = v.name ?? 'a removed character';
			counts.set(name, (counts.get(name) ?? 0) + 1);
		}
	}
	return [...counts].sort((a, b) => b[1] - a[1]);
}

export function staleSummary(render: BookCastRender): string {
	const reattributed = render.stale.filter((s) => s.attribution).length;
	const voices = staleVoices(render);
	const parts: string[] = [];
	if (reattributed > 0) parts.push(`lines reattributed in ${chapters(reattributed)}`);
	if (voices.length > 0) {
		parts.push(
			`new voices for ${voices.map(([name, n]) => `${name} (${chapters(n)})`).join(', ')}`
		);
	}
	return `${chapters(render.chapters.stale)} changed since rendered${parts.length ? `: ${parts.join('; ')}` : ''}.`;
}

export function renderLabel(render: BookCastRender): string {
	const todo = renderTodo(render);
	return todo > 0 && render.chapters.done > 0 ? `Render ${chapters(todo)}` : 'Render';
}

export function isCastJob(e: Pick<JobEvent, 'job_type' | 'entity_id'>, bookId: string): boolean {
	return e.entity_id === bookId && e.job_type.startsWith('book_cast');
}

export function percent(done: number, total: number): number {
	return total > 0 ? Math.round((done / total) * 100) : 0;
}
