import { link, route } from '#lib/shell/link.js';
import type { PlayMeta } from '../meta.js';
import type { PlayRequest } from '../request.js';
import type { Showing } from './host.svelte.js';

export function backTo(req: PlayRequest): { href: string; label: string } {
	const discover = req.debrid?.discover;
	if (discover) {
		const mediaType = req.kind === 'episode' ? 'tv' : 'movie';
		return {
			href: route('/discover/[mediaType]/[provider]/[providerId]', {
				mediaType,
				provider: discover,
				providerId: req.id
			}),
			label: 'Back'
		};
	}
	switch (req.kind) {
		case 'movie':
		case 'extra':
			return { href: route('/movies/[id]', { id: req.id }), label: 'Back to the movie' };
		case 'episode':
			return { href: route('/tv/episodes/[id]', { id: req.id }), label: 'Back to the episode' };
		case 'channel':
			return req.source === 'iptv'
				? { href: route('/livetv/iptv/[id]', { id: req.id }), label: 'Back to the channel' }
				: { href: link('/livetv'), label: 'Back to Live TV' };
		case 'recording':
			return { href: link('/livetv'), label: 'Back to Live TV' };
		default:
			return { href: link('/'), label: 'Back' };
	}
}

export const keyOf = (r: PlayRequest): string =>
	`${r.kind}/${r.id}/${r.from}/${r.fileId}/${r.extra?.playlist}/${r.catchup}/${r.streamId}/${r.debrid?.discover}/${!!r.debrid}`;

/** What the host needs to play a title. */
export function showingOf(
	play: { req: PlayRequest; meta: PlayMeta },
	Player: Showing['Player'],
	fresh: boolean
): Showing {
	const to = backTo(play.req);
	return { ...play, Player, fresh, key: keyOf(play.req), backHref: to.href, backLabel: to.label };
}
