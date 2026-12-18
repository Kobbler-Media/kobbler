import { detectCapabilities } from '#lib/api/capabilities.js';
import * as api from '#lib/api/stream.js';
import { nextEpisodeWarm } from './prewarm.js';
import { StreamSource, type StreamTarget } from './source.svelte.js';

export function streamSource(target: StreamTarget | undefined): StreamSource | null {
	return target
		? new StreamSource(target, { api, capabilities: detectCapabilities, warm: nextEpisodeWarm })
		: null;
}
