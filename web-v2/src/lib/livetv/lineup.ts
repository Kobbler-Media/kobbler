import type { LivetvChannelQuery } from '#lib/api/livetv.js';

export interface LineupFilters {
	q: string;
	network: string;
	kind: string;
	status: '' | 'enabled' | 'hidden' | 'favourite';
	guide: '' | 'yes' | 'no';
}

export function readFilters(p: URLSearchParams): LineupFilters {
	const status = p.get('status');
	const guide = p.get('guide');
	return {
		q: p.get('q')?.trim() ?? '',
		network: p.get('network') ?? '',
		kind: p.get('kind') ?? '',
		status: status === 'enabled' || status === 'hidden' || status === 'favourite' ? status : '',
		guide: guide === 'yes' || guide === 'no' ? guide : ''
	};
}

export function lineupQuery(f: LineupFilters): LivetvChannelQuery {
	return {
		limit: 500,
		search: f.q || undefined,
		network: f.network || undefined,
		kind: f.kind || undefined,
		enabled: f.status === 'enabled' ? true : f.status === 'hidden' ? false : undefined,
		favourite: f.status === 'favourite' ? true : undefined,
		has_guide: f.guide === 'yes' ? true : f.guide === 'no' ? false : undefined
	};
}
