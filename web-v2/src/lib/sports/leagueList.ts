const PAGE = 60;
const MAX = 200;

export interface LeagueQuery {
	q: string;
	wanting: boolean;
	sort: 'title' | 'created_at';
	limit: number;
	/** League the A to Z bar jumped to; the page starts there. */
	from: string;
}

export function readLeagueQuery(p: URLSearchParams): LeagueQuery {
	return {
		q: p.get('q')?.trim() ?? '',
		wanting: p.get('show') === 'wanting',
		sort: p.get('sort') === 'recent' ? 'created_at' : 'title',
		limit: Math.min(MAX, Math.max(PAGE, Number(p.get('n')) || PAGE)),
		from: p.get('from') ?? ''
	};
}

/** The letter routes ignore search and the wanting filter, so the bar only fits the plain A to Z list. */
export function letterJumpAvailable(q: LeagueQuery): boolean {
	return q.sort === 'title' && !q.q && !q.wanting;
}

export function leagueListParams(q: LeagueQuery) {
	const base = {
		search: q.q || undefined,
		wanting: q.wanting || undefined,
		sort: q.sort,
		limit: q.limit
	};
	return q.from && letterJumpAvailable(q) ? { ...base, around: q.from, around_before: 0 } : base;
}

export function leagueUrlParams(
	q: LeagueQuery,
	patch: Record<string, string | number | undefined>
) {
	return {
		q: q.q || undefined,
		show: q.wanting ? 'wanting' : undefined,
		sort: q.sort === 'created_at' ? 'recent' : undefined,
		from: q.from || undefined,
		...patch
	};
}
