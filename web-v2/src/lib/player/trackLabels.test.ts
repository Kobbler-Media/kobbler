import { describe, expect, it } from 'vitest';
import type { PlaybackAudioTrack, PlaybackSubtitleTrack } from '#lib/api/types.js';
import { audioLabel, distinct, subtitleLabel } from './trackLabels.js';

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

const RELEASE = 'Some.Film.2005.720p.BluRay.DTS.x264-GROUP';

describe('audioLabel', () => {
	it.each([
		[audio({}), 'English', 'E-AC-3 5.1'],
		[
			audio({ codec: 'aac', channels: 2, title: 'Commentary' }),
			'English',
			'AAC stereo · Commentary'
		],
		[audio({ title: 'English' }), 'English', 'E-AC-3 5.1'],
		[audio({ title: RELEASE }), 'English', 'E-AC-3 5.1'],
		[audio({ title: 'My Film 1080p WEB x265' }), 'English', 'E-AC-3 5.1'],
		[audio({ title: RELEASE, language: null, language_name: null }), 'Track 1', 'E-AC-3 5.1'],
		[audio({ title: 'DTS-HD MA 5.1' }), 'English', 'E-AC-3 5.1 · DTS-HD MA 5.1'],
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
		],
		[sub({ title: 'forced', is_forced: true }), 'English', 'SRT · Forced'],
		[sub({ title: 'SDH', is_hearing_impaired: true }), 'English', 'SRT · SDH']
	])('%#', (s, name, detail) => {
		expect(subtitleLabel(s)).toEqual({ name, detail });
	});
});

it('numbers tracks that would read the same', () => {
	const srt = { name: 'English', detail: 'SRT' };
	const sdh = { name: 'English', detail: 'SRT · SDH' };
	expect(distinct([srt, sdh, srt]).map((l) => l.name)).toEqual(['English', 'English', 'English 2']);
});
