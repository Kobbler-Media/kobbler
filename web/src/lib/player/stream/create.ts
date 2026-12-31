import { detectCapabilities } from '#lib/api/capabilities.js';
import * as api from '#lib/api/stream.js';
import { nextEpisodeWarm } from './prewarm.js';
import { StreamSource, type StreamTarget } from './source.svelte.js';
import { unplayedPicks } from './unplayed.js';

const unplayed = unplayedPicks();

export const streamSource = (target: StreamTarget): StreamSource =>
	new StreamSource(target, {
		api,
		capabilities: detectCapabilities,
		warm: nextEpisodeWarm,
		unplayed
	});
