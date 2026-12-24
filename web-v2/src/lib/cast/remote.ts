import * as api from '#lib/api/index.js';
import { route } from '#lib/shell/link.js';
import { Remote } from './remote.svelte.js';
import { castState } from './state.svelte.js';

export const remote = new Remote({
	cast: castState,
	save: (as, seconds) =>
		as.type === 'movie'
			? api.updateMoviePosition(as.id, seconds)
			: api.updateEpisodePosition(as.id, seconds),
	revoke: (token) => void api.revokePlaybackToken(token).catch(() => {}),
	endSession: api.destroyPlaybackSession,
	hrefFor: (id) => route('/play/[kind]/[id]', { kind: 'episode', id }),
	store: sessionStorage
});

castState.onEpisode = (e) => remote.follow(e);
