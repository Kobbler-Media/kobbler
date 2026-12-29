import { ApiError } from '#lib/api/client.js';
import type { StreamFailure } from './walk.js';

export const PLAYER_FAILURE_REASON = 'wont_play';
export const CACHE_FAILURE_REASON = 'download_failed';

const REASON_SENTENCES: Record<string, string> = {
	blocked: 'Your debrid service refused the release.',
	rate_limited: 'Your debrid service is limiting requests right now.',
	auth_failed: 'Your debrid service rejected its credentials. Check the keys in Settings.',
	not_cached: "The release isn't available on your debrid service.",
	timeout: 'Your debrid service took too long to respond.',
	unavailable: 'The stream service is unavailable right now.',
	not_video: "The release doesn't contain a playable video.",
	[PLAYER_FAILURE_REASON]: "This browser couldn't play them.",
	[CACHE_FAILURE_REASON]: 'The download failed on your debrid service.'
};

function dominantFailure(failures: StreamFailure[]): StreamFailure | undefined {
	const counts = new Map<string, number>();
	let best: StreamFailure | undefined;
	let bestCount = 0;
	for (const failure of failures) {
		const key = failure.reason ?? failure.message;
		const count = (counts.get(key) ?? 0) + 1;
		counts.set(key, count);
		if (count > bestCount) {
			best = failure;
			bestCount = count;
		}
	}
	return best;
}

export function explainFailure(failure: StreamFailure): string {
	return (failure.reason && REASON_SENTENCES[failure.reason]) || failure.message;
}

export function summarizeFailures(failures: StreamFailure[], tried: number): string {
	const lead =
		tried <= 1
			? "The stream we tried wouldn't play."
			: `None of the ${tried} streams we tried would play.`;
	const dominant = dominantFailure(failures);
	return dominant ? `${lead} ${explainFailure(dominant)}` : lead;
}

/** Why a search came back empty. Search errors are indexer and network text, never shown as is. */
export function summarizeNoStreams(
	search: { errors: readonly string[] } | { failed: unknown }
): string {
	if ('failed' in search) {
		const status = search.failed instanceof ApiError ? search.failed.status : 0;
		if (status === 400) return "Streaming isn't set up on this server yet.";
		if (status === 403 || status === 404) return "This title can't be streamed on this profile.";
		return "The stream search service isn't answering. Try again in a moment.";
	}
	const none = "We couldn't find a stream for this title.";
	return search.errors.length > 0
		? `${none} Some stream sources didn't answer, so trying again later may help.`
		: none;
}
