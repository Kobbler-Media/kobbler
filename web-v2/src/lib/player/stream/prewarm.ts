import * as api from '#lib/api/stream.js';
import type { StreamOption, StreamPrewarmParams } from '#lib/api/stream.js';
import type { PlaybackSessionResponse } from '#lib/api/types.js';

const PREWARM_DELAY_MS = 1_000;
// The server lets an untouched prewarm go after about five minutes.
const PREWARM_TOUCH_MS = 90_000;

export interface ClaimedPrewarm {
	session: PlaybackSessionResponse;
	option: StreamOption;
}

export type PrewarmApi = Pick<
	typeof api,
	'streamPrewarm' | 'claimStreamPrewarm' | 'touchStreamPrewarm' | 'releaseStreamPrewarm'
>;

export type Prewarm = ReturnType<typeof createPrewarm>;

const pageVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

function keyOf(params: StreamPrewarmParams) {
	return JSON.stringify({ ...params, capabilities: undefined, start_time: undefined });
}

/**
 * One release warmed ahead of the viewer asking for it. It can outlive the
 * player that started it, so the next episode's player can claim it; `linger`
 * gives that player a moment before an unclaimed warm is let go.
 */
export function createPrewarm(deps: PrewarmApi = api, isVisible: () => boolean = pageVisible) {
	let key: string | null = null;
	let id: string | null = null;
	let option: StreamOption | null = null;
	let delay: ReturnType<typeof setTimeout> | null = null;
	let touch: ReturnType<typeof setInterval> | null = null;
	let lingerTimer: ReturnType<typeof setTimeout> | null = null;
	let warming: Promise<void> | null = null;
	let generation = 0;

	function forget() {
		generation++;
		if (delay) clearTimeout(delay);
		if (touch) clearInterval(touch);
		if (lingerTimer) clearTimeout(lingerTimer);
		delay = touch = lingerTimer = warming = null;
		key = id = option = null;
	}

	function release(keepalive = false) {
		const held = id;
		forget();
		if (held) deps.releaseStreamPrewarm(held, keepalive).catch(() => {});
	}

	async function warm(gen: number, params: StreamPrewarmParams) {
		try {
			const res = await deps.streamPrewarm(params);
			if (!res) return;
			if (gen !== generation) {
				deps.releaseStreamPrewarm(res.prewarm_id).catch(() => {});
				return;
			}
			id = res.prewarm_id;
			option = res.option ?? null;
			touch = setInterval(() => {
				if (id && isVisible()) deps.touchStreamPrewarm(id).catch(() => {});
			}, PREWARM_TOUCH_MS);
		} catch {
			// Best effort: without a warm release the player walks the search as usual.
		}
	}

	function start(params: StreamPrewarmParams, delayMs = PREWARM_DELAY_MS) {
		const next = keyOf(params);
		if (next === key) return;
		release();
		key = next;
		const gen = generation;
		delay = setTimeout(() => {
			delay = null;
			warming = warm(gen, params);
		}, delayMs);
	}

	async function claim(params: StreamPrewarmParams): Promise<ClaimedPrewarm | null> {
		if (key === null) return null;
		if (key !== keyOf(params) || delay) {
			release();
			return null;
		}
		if (lingerTimer) clearTimeout(lingerTimer);
		lingerTimer = null;
		const gen = generation;
		await warming;
		if (gen !== generation || !id || !option) {
			if (gen === generation) release();
			return null;
		}
		const claimed = { id, option };
		forget();
		try {
			const res = await deps.claimStreamPrewarm(claimed.id);
			return api.isStreamCaching(res) ? null : { session: res, option: claimed.option };
		} catch {
			return null;
		}
	}

	function linger(ms: number) {
		if (key === null || lingerTimer) return;
		lingerTimer = setTimeout(() => release(), ms);
	}

	return { start, claim, release, linger };
}

/** The next episode's warm, shared by consecutive players. */
export const nextEpisodeWarm = createPrewarm();
