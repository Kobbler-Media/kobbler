import { describe, expect, it } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { followError, speechError } from './errors.js';

describe('speechError', () => {
	it.each([
		[
			'read aloud switched off',
			new ApiError(503, 'TTS is not enabled'),
			"Read aloud isn't turned on for this server."
		],
		[
			'a voice service that is down',
			new ApiError(502, 'connect ECONNREFUSED 192.0.2.10:8880'),
			"The voice service isn't answering. Try again in a moment."
		],
		[
			'a server fault',
			new ApiError(500, 'thread panicked at src/tts.rs'),
			"The voice service isn't answering. Try again in a moment."
		],
		[
			'a profile without access',
			new ApiError(403, 'forbidden'),
			"This profile can't use read aloud."
		],
		[
			'text the voice refuses',
			new ApiError(400, 'Text must be 1-50000 characters'),
			"This passage couldn't be read aloud."
		],
		['no connection', new TypeError('Failed to fetch'), "Couldn't reach the server."],
		[
			'anything else',
			new Error('stream ended: koblem /v1/audio 504'),
			'Read aloud stopped. Try again in a moment.'
		]
	])('%s', (_name, e, want) => {
		expect(speechError(e)).toBe(want);
	});
});

describe('followError', () => {
	it.each([
		[
			'an unmatched book',
			new ApiError(404, 'no sync map for 0193'),
			"The audiobook isn't matched to this ebook yet."
		],
		['no connection', new TypeError('Failed to fetch'), "Couldn't reach the server."],
		[
			'anything else',
			new ApiError(500, 'sqlx: relation does not exist'),
			"Couldn't start the audiobook. Try again in a moment."
		]
	])('%s', (_name, e, want) => {
		expect(followError(e)).toBe(want);
	});
});
