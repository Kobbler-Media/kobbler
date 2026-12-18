import { describe, expect, it } from 'vitest';
import type { PlaybackAudioTrack, PlaybackSubtitleTrack } from '#lib/api/types.js';
import { audioLabel, subtitleLabel } from './trackLabels.js';

const audio = (over: Partial<PlaybackAudioTrack>): PlaybackAudioTrack => ({
	stream_index: 1,
	codec: 'eac3',
	channels: 6,
	language: 'eng',
	language_name: 'English',
	title: null,
	is_default: true,
	...over
});
const sub = (over: Partial<PlaybackSubtitleTrack>): PlaybackSubtitleTrack => ({
	track_id: 't',
	stream_index: 3,
	codec: 'subrip',
	language: 'eng',
	language_name: 'English',
	title: null,
	url: '/x.vtt',
	format: 'vtt',
	is_default: false,
	is_forced: false,
	is_hearing_impaired: false,
	requires_transcode: false,
	...over
});

describe('audioLabel', () => {
	it.each([
		[audio({}), 'English', 'E-AC-3 5.1'],
		[
			audio({ codec: 'aac', channels: 2, title: 'Commentary' }),
			'English',
			'AAC stereo · Commentary'
		],
		[audio({ title: 'English' }), 'English', 'E-AC-3 5.1'],
		[
			audio({ language: null, language_name: null, title: null, codec: 'dts', channels: 8 }),
			'Track 1',
			'DTS 7.1'
		]
	])('%#', (a, name, detail) => {
		expect(audioLabel(a)).toEqual({ name, detail });
	});
});

describe('subtitleLabel', () => {
	it.each([
		[sub({}), 'English', 'SRT'],
		[
			sub({ codec: 'ass', format: 'ass', title: 'Signs', is_forced: true }),
			'English',
			'ASS · Signs · Forced'
		],
		[
			sub({
				codec: 'hdmv_pgs_subtitle',
				format: 'burn_in',
				requires_transcode: true,
				is_hearing_impaired: true
			}),
			'English',
			'PGS · SDH · Burned in'
		]
	])('%#', (s, name, detail) => {
		expect(subtitleLabel(s)).toEqual({ name, detail });
	});
});
