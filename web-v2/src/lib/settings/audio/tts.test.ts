import { describe, expect, it } from 'vitest';
import type { TtsStatus } from '#lib/api/voices.js';
import { ttsStatusLine } from './tts.js';

const status = (over: Partial<TtsStatus>): TtsStatus => ({
	enabled: true,
	service_url: 'http://tts:8880',
	voices: [{ id: 'af_heart', name: 'Heart' }],
	default_voice: null,
	engine: 'kokoro',
	supports_emotion: false,
	supports_alignment: false,
	...over
});

describe('ttsStatusLine', () => {
	it.each([
		['off in config', status({}), false, 'Read aloud is off.', 'off'],
		['status failed', null, true, 'Could not ask the speech service for its status.', 'warn'],
		[
			'no voices',
			status({ enabled: false, voices: [], engine: 'breeze' }),
			true,
			'BreezeTTS 2 is not answering: it listed no voices.',
			'warn'
		],
		['one voice', status({}), true, 'Kokoro, 1 voice, healthy', 'ok'],
		[
			'many voices',
			status({
				engine: 'chatterbox',
				voices: [
					{ id: 'a', name: 'A' },
					{ id: 'b', name: 'B' }
				]
			}),
			true,
			'Chatterbox, 2 voices, healthy',
			'ok'
		]
	] as const)('%s', (_n, s, enabled, text, tone) => {
		expect(ttsStatusLine(s, enabled)).toEqual({ text, tone });
	});
});
