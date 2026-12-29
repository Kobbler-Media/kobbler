import { route } from '#lib/shell/link.js';
import type { PlayRequest } from '../request.js';

/** The player's address for what a request plays, wherever in it that starts. */
export function placeOf(r: PlayRequest): string {
	return route(
		'/play/[kind]/[id]',
		{ kind: r.kind, id: r.id },
		{
			file: r.fileId ?? undefined,
			extra: r.extra?.fileId ?? undefined,
			playlist: r.extra?.playlist ?? undefined,
			source: r.source === 'iptv' ? 'iptv' : undefined,
			stream: r.streamId ?? undefined,
			catchup: r.catchup ?? undefined,
			debrid: r.debrid && !r.debrid.discover ? 1 : undefined,
			discover: r.debrid?.discover ?? undefined,
			season: r.debrid?.season ?? undefined,
			episode: r.debrid?.episode ?? undefined
		}
	);
}
