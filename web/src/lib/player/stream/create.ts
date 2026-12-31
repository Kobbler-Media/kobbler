import { detectCapabilities } from '#lib/api/capabilities.js';
import * as api from '#lib/api/stream.js';
import { nextEpisodeWarm } from './prewarm.js';
import { StreamSource, type StreamTarget } from './source.svelte.js';

const unplayed = new Set<string>();

export const streamSource = (target: StreamTarget): StreamSource =>
	new StreamSource(target, {
		api,
		capabilities: detectCapabilities,
		warm: nextEpisodeWarm,
		unplayed
	});
