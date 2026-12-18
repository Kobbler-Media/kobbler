import { getSportsLeagueAvailableLetters, getSportsLeagues } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { leagueListParams, letterJumpAvailable, readLeagueQuery } from '#lib/sports/leagueList.js';

export async function load({ url }) {
	const q = readLeagueQuery(url.searchParams);
	const [res, letters] = await Promise.all([
		must(getSportsLeagues(leagueListParams(q))),
		letterJumpAvailable(q)
			? getSportsLeagueAvailableLetters().catch(() => [] as string[])
			: Promise.resolve([] as string[])
	]);
	return { query: q, leagues: res.items, more: !!res.next_cursor, total: res.total_count, letters };
}
