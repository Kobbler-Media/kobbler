import type { TtsVoice, UserVoicePreset, VoicePresetWritable } from '#lib/api/voices.js';

export const MAX_PRESETS = 10;
export const SPEAKERS = ['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9'];
export const PREVIEW_TEXT =
	'The quick brown fox jumps over the lazy dog. Every voice has its own character and warmth.';

export type ClipSource = 'file' | 'audiobook' | 'description';

export interface AudiobookSelection {
	audiobookId: string;
	chapterIndex: number;
	offsetSeconds: number;
	durationSeconds: number;
}

export interface PresetForm {
	name: string;
	voice: string;
	speed: number;
	temperature: number | null;
	refText: string;
	instructions: string;
	speaker: string;
	seed: number | null;
	topP: number | null;
	topK: number | null;
	repetitionPenalty: number | null;
	maxNewFrames: number | null;
	source: ClipSource;
}

export function emptyForm(): PresetForm {
	return {
		name: '',
		voice: '',
		speed: 1,
		temperature: null,
		refText: '',
		instructions: '',
		speaker: '',
		seed: null,
		topP: null,
		topK: null,
		repetitionPenalty: null,
		maxNewFrames: null,
		source: 'file'
	};
}

export function formFromPreset(p: UserVoicePreset): PresetForm {
	return {
		name: p.name,
		voice: p.voice ?? '',
		speed: p.speed,
		temperature: p.temperature,
		refText: p.ref_text ?? '',
		instructions: p.instructions ?? '',
		speaker: p.speaker ?? '',
		seed: p.seed,
		topP: p.top_p,
		topK: p.top_k,
		repetitionPenalty: p.repetition_penalty,
		maxNewFrames: p.max_new_frames,
		source: p.instructions ? 'description' : 'file'
	};
}

export function nameError(name: string): string {
	const n = name.trim();
	if (!n) return 'Enter a name.';
	if (n.length > 100) return 'Use 100 characters or fewer.';
	return '';
}

/** Body for create and update. Engine-only fields are cleared (null) off
 *  BreezeTTS 2 so a preset never keeps knobs the current engine ignores. */
export function buildPayload(
	f: PresetForm,
	isBreeze: boolean
): VoicePresetWritable & { name: string } {
	const described = isBreeze && f.source === 'description';
	return {
		name: f.name.trim(),
		voice: described ? 'default' : f.voice.trim() || null,
		speed: f.speed,
		temperature: f.temperature,
		ref_text: isBreeze && !described ? f.refText.trim() || null : null,
		instructions: described ? f.instructions.trim() || null : null,
		speaker: isBreeze ? f.speaker.trim() || null : null,
		seed: isBreeze ? f.seed : null,
		top_p: isBreeze ? f.topP : null,
		top_k: isBreeze ? f.topK : null,
		repetition_penalty: isBreeze ? f.repetitionPenalty : null,
		max_new_frames: isBreeze ? f.maxNewFrames : null
	};
}

export function voiceName(p: UserVoicePreset, voices: TtsVoice[]): string {
	if (p.clip_filename) return 'Cloned from a clip';
	if (p.instructions) return 'Designed from a description';
	if (p.voice) return voices.find((v) => v.id === p.voice)?.name ?? p.voice;
	return 'Engine default voice';
}

const fixed = (n: number) => n.toFixed(2);

/** One line under the preset's name. Tuning knobs only in the Advanced view. */
export function presetSummary(p: UserVoicePreset, voices: TtsVoice[], advanced: boolean): string {
	const parts = [voiceName(p, voices), `${fixed(p.speed)}x speed`];
	if (p.temperature != null) parts.push(`variation ${fixed(p.temperature)}`);
	if (p.ref_text) parts.push('clip transcribed');
	if (p.seed != null) parts.push(`seed ${p.seed}`);
	if (advanced) {
		if (p.speaker) parts.push(`speaker ${p.speaker}`);
		if (p.top_p != null) parts.push(`top_p ${fixed(p.top_p)}`);
		if (p.top_k != null) parts.push(`top_k ${p.top_k}`);
		if (p.repetition_penalty != null)
			parts.push(`repetition_penalty ${fixed(p.repetition_penalty)}`);
		if (p.max_new_frames != null) parts.push(`max_new_frames ${p.max_new_frames}`);
	}
	return parts.join(', ');
}

/** BreezeTTS 2 clones a clip much better when it knows what the clip says. */
export function needsTranscript(p: UserVoicePreset, isBreeze: boolean): boolean {
	return isBreeze && !!p.clip_filename && !p.ref_text;
}

/** Voice to synthesise a test with: the picked voice, else the preset's own saved clip. */
export function testVoice(
	f: PresetForm,
	presetId: string | null,
	hasSavedClip: boolean
): string | undefined {
	if (f.voice.trim()) return f.voice.trim();
	if (presetId && hasSavedClip && f.source !== 'description') return `preset-${presetId}`;
	return undefined;
}

export function clock(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Three seeds small enough to jot down. */
export function randomSeeds(rand: () => number = Math.random): number[] {
	return [0, 1, 2].map(() => Math.floor(rand() * 1_000_000) + 1);
}
