import { describe, expect, it } from 'vitest';
import type { UserVoicePreset } from '#lib/api/voices.js';
import {
	buildPayload,
	clock,
	emptyForm,
	formFromPreset,
	nameError,
	needsTranscript,
	presetSummary,
	randomSeeds,
	testVoice,
	voiceName
} from './preset.js';

const preset = (over: Partial<UserVoicePreset> = {}): UserVoicePreset => ({
	id: 'p1',
	name: 'Narrator',
	voice: null,
	clip_filename: null,
	speed: 1,
	temperature: null,
	ref_text: null,
	instructions: null,
	speaker: null,
	seed: null,
	top_p: null,
	top_k: null,
	repetition_penalty: null,
	max_new_frames: null,
	created_at: '',
	...over
});
const voices = [{ id: 'af_heart', name: 'Heart' }];

describe('nameError', () => {
	it.each([
		['', 'Enter a name.'],
		['   ', 'Enter a name.'],
		['x'.repeat(101), 'Use 100 characters or fewer.'],
		['Bedtime', '']
	])('%j', (name, want) => expect(nameError(name)).toBe(want));
});

describe('formFromPreset', () => {
	it.each([
		[
			'plain',
			preset({ voice: 'af_heart', speed: 1.25 }),
			{ voice: 'af_heart', speed: 1.25, source: 'file' }
		],
		[
			'described',
			preset({ voice: 'default', instructions: 'A calm voice' }),
			{ instructions: 'A calm voice', source: 'description' }
		],
		[
			'tuned',
			preset({ seed: 42, top_k: 50, ref_text: 'hello' }),
			{ seed: 42, topK: 50, refText: 'hello' }
		]
	])('%s', (_n, p, want) => expect(formFromPreset(p)).toMatchObject(want));
});

describe('buildPayload', () => {
	const tuned = {
		...emptyForm(),
		name: ' Night ',
		voice: 'af_heart',
		refText: ' it was ',
		instructions: 'warm',
		speaker: 'S3',
		seed: 7,
		topP: 0.9,
		topK: 40,
		repetitionPenalty: 1.2,
		maxNewFrames: 1024,
		temperature: 0.5
	};
	it.each([
		[
			'other engine clears engine-only fields',
			tuned,
			false,
			{
				name: 'Night',
				voice: 'af_heart',
				temperature: 0.5,
				ref_text: null,
				instructions: null,
				speaker: null,
				seed: null,
				top_p: null,
				top_k: null,
				repetition_penalty: null,
				max_new_frames: null
			}
		],
		[
			'breeze with a clip keeps ref text, drops description',
			tuned,
			true,
			{
				voice: 'af_heart',
				ref_text: 'it was',
				instructions: null,
				speaker: 'S3',
				seed: 7,
				top_p: 0.9,
				top_k: 40,
				repetition_penalty: 1.2,
				max_new_frames: 1024
			}
		],
		[
			'breeze voice design uses the default voice and no ref text',
			{ ...tuned, source: 'description' as const },
			true,
			{ voice: 'default', ref_text: null, instructions: 'warm' }
		],
		['empty voice is null', { ...emptyForm(), name: 'A' }, false, { voice: null, speed: 1 }]
	])('%s', (_n, f, breeze, want) => expect(buildPayload(f, breeze)).toMatchObject(want));
});

describe('voiceName and presetSummary', () => {
	it.each([
		[preset({ clip_filename: 'p1.wav', voice: 'af_heart' }), 'Cloned from a clip'],
		[preset({ instructions: 'calm' }), 'Designed from a description'],
		[preset({ voice: 'af_heart' }), 'Heart'],
		[preset({ voice: 'bf_emma' }), 'bf_emma'],
		[preset(), 'Engine default voice']
	])('voiceName %#', (p, want) => expect(voiceName(p, voices)).toBe(want));

	const p = preset({
		voice: 'af_heart',
		speed: 1.5,
		temperature: 0.8,
		seed: 9,
		top_p: 0.95,
		speaker: 'S1',
		ref_text: 'x'
	});
	it.each([
		[false, 'Heart, 1.50x speed, variation 0.80, clip transcribed, seed 9'],
		[true, 'Heart, 1.50x speed, variation 0.80, clip transcribed, seed 9, speaker S1, top_p 0.95']
	])('summary advanced=%s', (adv, want) => expect(presetSummary(p, voices, adv)).toBe(want));
});

describe('needsTranscript', () => {
	it.each([
		[preset({ clip_filename: 'c.wav' }), true, true],
		[preset({ clip_filename: 'c.wav', ref_text: 'hi' }), true, false],
		[preset({ clip_filename: 'c.wav' }), false, false],
		[preset(), true, false]
	])('%#', (p, breeze, want) => expect(needsTranscript(p, breeze)).toBe(want));
});

describe('testVoice', () => {
	it.each([
		[{ ...emptyForm(), voice: 'af_heart' }, 'p1', true, 'af_heart'],
		[emptyForm(), 'p1', true, 'preset-p1'],
		[emptyForm(), 'p1', false, undefined],
		[emptyForm(), null, true, undefined],
		[{ ...emptyForm(), source: 'description' as const }, 'p1', true, undefined]
	])('%#', (f, id, clip, want) => expect(testVoice(f, id, clip)).toBe(want));
});

describe('clock', () => {
	it.each([
		[0, '0:00'],
		[59.9, '0:59'],
		[61, '1:01'],
		[3600, '60:00'],
		[-3, '0:00']
	])('%s', (s, want) => expect(clock(s)).toBe(want));
});

it('randomSeeds stays in 1..1,000,000', () => {
	expect(randomSeeds(() => 0)).toEqual([1, 1, 1]);
	expect(randomSeeds(() => 0.999999)).toEqual([1000000, 1000000, 1000000]);
});
