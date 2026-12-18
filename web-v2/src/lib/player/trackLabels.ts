import type { PlaybackAudioTrack, PlaybackSubtitleTrack } from '#lib/api/types.js';

export interface TrackLabel {
	name: string;
	detail: string;
}

const AUDIO_CODECS: Record<string, string> = {
	aac: 'AAC',
	ac3: 'AC-3',
	eac3: 'E-AC-3',
	truehd: 'TrueHD',
	dts: 'DTS',
	flac: 'FLAC',
	opus: 'Opus',
	mp3: 'MP3',
	vorbis: 'Vorbis',
	pcm_s16le: 'PCM',
	pcm_s24le: 'PCM'
};

const SUBTITLE_CODECS: Record<string, string> = {
	subrip: 'SRT',
	srt: 'SRT',
	ass: 'ASS',
	ssa: 'SSA',
	webvtt: 'VTT',
	mov_text: 'Text',
	hdmv_pgs_subtitle: 'PGS',
	dvd_subtitle: 'VobSub',
	dvb_subtitle: 'DVB'
};

function channels(n: number): string | null {
	if (n <= 0) return null;
	if (n === 1) return 'mono';
	if (n === 2) return 'stereo';
	if (n === 6) return '5.1';
	if (n === 8) return '7.1';
	return `${n}ch`;
}

const join = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(' · ');

function named(
	language_name: string | null,
	language: string | null,
	title: string | null,
	index: number
) {
	const name = language_name ?? language ?? title ?? `Track ${index}`;
	// A title that only repeats the language adds nothing.
	const extra = title && title.toLowerCase() !== name.toLowerCase() ? title : null;
	return { name, extra };
}

export function audioLabel(a: PlaybackAudioTrack): TrackLabel {
	const { name, extra } = named(a.language_name, a.language, a.title, a.stream_index);
	const codec = AUDIO_CODECS[a.codec] ?? a.codec.toUpperCase();
	return { name, detail: join([codec, channels(a.channels)].filter(Boolean).join(' '), extra) };
}

export function subtitleLabel(s: PlaybackSubtitleTrack): TrackLabel {
	const { name, extra } = named(s.language_name, s.language, s.title, s.stream_index);
	return {
		name,
		detail: join(
			SUBTITLE_CODECS[s.codec] ?? s.codec.toUpperCase(),
			extra,
			s.is_forced && 'Forced',
			s.is_hearing_impaired && 'SDH',
			s.requires_transcode && 'Burned in'
		)
	};
}
