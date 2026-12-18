import { listedSeasons, type DiscoverTitle } from '#lib/library/discoverDetail.js';
import { route } from '#lib/shell/link.js';

/** Where Play on a Discover page goes: the movie, or a show's first episode. Null when there is nothing out yet. */
export function discoverPlay(
	kind: string,
	provider: string,
	providerId: string,
	t: DiscoverTitle,
	now = Date.now()
): { href: string; label: string } | null {
	if (t.releaseDate && Date.parse(t.releaseDate) > now) return null;
	if (kind === 'movie')
		return {
			href: route('/play/[kind]/[id]', { kind: 'movie', id: providerId }, { discover: provider }),
			label: 'Play'
		};
	if (kind !== 'tv') return null;
	const first = listedSeasons(t.seasons).find(
		(s) =>
			s.season_number > 0 &&
			(s.episode_count ?? 1) > 0 &&
			!(s.air_date && Date.parse(s.air_date) > now)
	);
	if (!first) return null;
	return {
		href: route(
			'/play/[kind]/[id]',
			{ kind: 'episode', id: providerId },
			{ discover: provider, season: first.season_number, episode: 1 }
		),
		label: `Play S${first.season_number} E1`
	};
}
