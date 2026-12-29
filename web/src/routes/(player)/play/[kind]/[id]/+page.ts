import { error } from '@sveltejs/kit';
import { must } from '#lib/api/load.js';
import { loadLiveChannel } from '#lib/livetv/player/loadLiveChannel.js';
import { loadPlay } from '#lib/player/meta.js';
import { isLiveKind, parsePlayRequest } from '#lib/player/request.js';

// Each player's code loads beside its data, so only the one in use is fetched.
export async function load({ params, url }) {
	const req = parsePlayRequest(params.kind, params.id, url.searchParams);
	if (!req) error(404, 'Nothing to play here.');
	if (isLiveKind(req)) {
		const [live, view] = await Promise.all([
			must(loadLiveChannel(req.source === 'iptv' ? 'iptv' : 'tuner', req.id)),
			import('#lib/livetv/player/LivePlayer.svelte')
		]);
		return { req, meta: null, live, LivePlayer: view.default, Player: null };
	}
	const [play, view] = await Promise.all([
		must(loadPlay(req)),
		import('#lib/player/Player.svelte')
	]);
	return { ...play, live: null, LivePlayer: null, Player: view.default };
}
