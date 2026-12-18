import { relativePath } from './labels.js';

export interface Move {
	from: string;
	to: string;
	unconfirmed: boolean;
	/** Another file in the preview goes to the same place. */
	clash: boolean;
}

export interface ReorgSummary {
	renamed: number;
	unconfirmed: number;
	alreadyRight: number;
	errors: number;
	moves: Move[];
	/** The server sends only the first changes of a big preview. */
	truncated: boolean;
}

export function reorgSummary(
	result: Record<string, unknown> | null | undefined,
	rootPath: string
): ReorgSummary {
	const n = (v: unknown) => (typeof v === 'number' ? v : 0);
	const raw = Array.isArray(result?.changes) ? (result.changes as Record<string, unknown>[]) : [];
	const targets = new Map<string, number>();
	for (const c of raw)
		if (typeof c.to === 'string') targets.set(c.to, (targets.get(c.to) ?? 0) + 1);
	return {
		renamed: n(result?.renamed),
		unconfirmed: n(result?.renamed_unconfirmed),
		alreadyRight: n(result?.already_correct),
		errors: n(result?.errors),
		moves: raw
			.filter((c) => typeof c.from === 'string' && typeof c.to === 'string')
			.map((c) => ({
				from: relativePath(c.from as string, rootPath),
				to: relativePath(c.to as string, rootPath),
				unconfirmed: c.unconfirmed === true,
				clash: (targets.get(c.to as string) ?? 0) > 1
			})),
		truncated: result?.truncated === true
	};
}

export function reorgLine(s: ReorgSummary, preview: boolean): string {
	const total = s.renamed + s.unconfirmed;
	const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
	if (total === 0 && s.errors === 0) return 'Every file already matches the naming template.';
	const head = preview ? `${files(total)} would move` : `Moved ${files(total)}`;
	const extra = [
		s.unconfirmed ? `${s.unconfirmed} not yet confirmed` : '',
		s.alreadyRight ? `${s.alreadyRight} already in place` : '',
		s.errors ? `${s.errors} could not be moved` : ''
	].filter(Boolean);
	return extra.length ? `${head} (${extra.join(', ')}).` : `${head}.`;
}

/** The server renames without checking the target, so two files headed for
 *  the same name means one replaces the other on disk. */
export function clashCount(s: ReorgSummary): number {
	return s.moves.filter((m) => m.clash).length;
}
