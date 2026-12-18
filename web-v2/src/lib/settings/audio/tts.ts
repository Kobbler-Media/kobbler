import type { TtsStatus } from '#lib/api/voices.js';

export const ENGINE_LABELS: Record<TtsStatus['engine'], string> = {
	breeze: 'BreezeTTS 2',
	chatterbox: 'Chatterbox',
	kokoro: 'Kokoro',
	openai: 'OpenAI-compatible',
	auto: 'Detected engine'
};

export const SAMPLE_SENTENCE =
	'The old house stood at the end of a winding lane, its windows dark against the evening sky.';

export interface StatusLine {
	text: string;
	tone: 'ok' | 'warn' | 'off';
}

/** `enabled` is the saved tts_enabled. The server reports enabled=false both
 *  when read aloud is off and when the engine returned no voices. */
export function ttsStatusLine(s: TtsStatus | null, enabled: boolean): StatusLine {
	if (!enabled) return { text: 'Read aloud is off.', tone: 'off' };
	if (!s) return { text: 'Could not ask the speech service for its status.', tone: 'warn' };
	const engine = ENGINE_LABELS[s.engine] ?? s.engine;
	if (!s.enabled) return { text: `${engine} is not answering: it listed no voices.`, tone: 'warn' };
	const n = s.voices.length;
	return { text: `${engine}, ${n} ${n === 1 ? 'voice' : 'voices'}, healthy`, tone: 'ok' };
}
