import { error } from '@sveltejs/kit';
import { must } from '#lib/api/load.js';
import { loadTuner } from '#lib/livetv/player/loadTuner.js';
import { loadPlayMeta } from '#lib/player/meta.js';
import { isTunerChannel, parsePlayRequest } from '#lib/player/request.js';

// Each player's code loads beside its data, so only the one in use is fetched.
export async function load({ params, url }) {
	const req = parsePlayRequest(params.kind, params.id, url.searchParams);
	if (!req) error(404, 'Nothing to play here.');
	if (isTunerChannel(req)) {
		const [tuner, view] = await Promise.all([
			must(loadTuner(req.id)),
			import('#lib/livetv/player/TunerPlayer.svelte')
		]);
		return { req, meta: null, tuner, TunerPlayer: view.default, Player: null };
	}
	const [meta, view] = await Promise.all([
		must(loadPlayMeta(req)),
		import('#lib/player/Player.svelte')
	]);
	return { req, meta, tuner: null, TunerPlayer: null, Player: view.default };
}
