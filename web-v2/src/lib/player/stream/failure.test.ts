import { describe, expect, it } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { summarizeFailures, summarizeNoStreams } from './failure.js';
import type { StreamFailure } from './walk.js';

const f = (reason: string | undefined, message = `server says ${reason}`): StreamFailure => ({
	message,
	reason,
	detail: reason ? `raw ${reason}` : undefined,
	release: `Release ${reason}`
});

describe('summarizeFailures', () => {
	it.each([
		[
			'names the count and the dominant reason',
			[f('blocked'), f('timeout'), f('blocked')],
			3,
			'None of the 3 streams we tried would play. Your debrid service refused the release.'
		],
		[
			'uses the singular for one stream',
			[f('not_video')],
			1,
			"The stream we tried wouldn't play. The release doesn't contain a playable video."
		],
		[
			'breaks ties by the first failure seen',
			[f('rate_limited'), f('auth_failed')],
			2,
			'None of the 2 streams we tried would play. Your debrid service is limiting requests right now.'
		],
		[
			'falls back to the server sentence for an unknown reason',
			[f('mystery', 'Something odd happened.')],
			1,
			"The stream we tried wouldn't play. Something odd happened."
		],
		[
			'falls back to the message when there is no reason',
			[f(undefined, 'Network down')],
			2,
			'None of the 2 streams we tried would play. Network down'
		],
		[
			'names the player when the browser could not play them',
			[f('wont_play'), f('wont_play')],
			2,
			"None of the 2 streams we tried would play. This browser couldn't play them."
		],
		[
			'says only the count when nothing failed loudly',
			[],
			2,
			'None of the 2 streams we tried would play.'
		]
	])('%s', (_name, failures, tried, expected) => {
		expect(summarizeFailures(failures, tried)).toBe(expected);
	});
});

describe('summarizeNoStreams', () => {
	it.each([
		['an empty result', { errors: [] }, "We couldn't find a stream for this title."],
		[
			'sources that failed, never their raw text',
			{ errors: ['torrentio: GET https://x.example/abc123 timed out after 30s'] },
			"We couldn't find a stream for this title. Some stream sources didn't answer, so trying again later may help."
		],
		[
			'streaming that is not set up',
			{ failed: new ApiError(400, 'Kobload Base URL not configured. Go to Settings') },
			"Streaming isn't set up on this server yet."
		],
		[
			'a profile that may not stream it',
			{ failed: new ApiError(404, 'not available on a Kids profile') },
			"This title can't be streamed on this profile."
		],
		[
			'a forbidden profile',
			{ failed: new ApiError(403, 'forbidden') },
			"This title can't be streamed on this profile."
		],
		[
			'a search service that is down',
			{ failed: new ApiError(502, 'error sending request for url (http://192.0.2.11:8080)') },
			"The stream search service isn't answering. Try again in a moment."
		],
		[
			'no connection at all',
			{ failed: new TypeError('Failed to fetch') },
			"The stream search service isn't answering. Try again in a moment."
		]
	] as const)('%s', (_name, input, want) => {
		expect(summarizeNoStreams(input)).toBe(want);
	});
});
