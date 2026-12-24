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

const RESOLUTION = /\b(480|720|1080|2160)[pi]\b/i;
const RELEASE_WORD = /\b(blu-?ray|web|web-?rip|web-?dl|hdtv|[xh]\.?26[45]|hevc)\b/i;

/** Some files carry their release name as the title of every track. */
function isReleaseName(title: string): boolean {
	if (!/\s/.test(title) && (title.match(/[._]/g)?.length ?? 0) >= 3) return true;
	return RESOLUTION.test(title) && RELEASE_WORD.test(title);
}

/** Tracks that would read the same are numbered. */
export function distinct<T extends TrackLabel>(labels: T[]): T[] {
	const seen = new Map<string, number>();
	return labels.map((l) => {
		const key = `${l.name}|${l.detail}`;
		const n = (seen.get(key) ?? 0) + 1;
		seen.set(key, n);
		return n > 1 ? { ...l, name: `${l.name} ${n}` } : l;
	});
}

function named(
	language_name: string | null,
	language: string | null,
	given: string | null,
	index: number
) {
	const title = given && !isReleaseName(given) ? given : null;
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
	const flags = [s.is_forced && 'Forced', s.is_hearing_impaired && 'SDH'];
	const repeatsFlag = flags.some((f) => f && f.toLowerCase() === extra?.toLowerCase());
	return {
		name,
		detail: join(
			SUBTITLE_CODECS[s.codec] ?? s.codec.toUpperCase(),
			!repeatsFlag && extra,
			...flags,
			s.requires_transcode && 'Burned in'
		)
	};
}
