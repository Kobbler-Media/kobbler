/** What kobload calls a codec, and what people call it. */
const SPECS: Record<string, string> = {
	avc: 'H.264',
	h264: 'H.264',
	hevc: 'HEVC',
	h265: 'HEVC',
	av1: 'AV1',
	vp9: 'VP9',
	vc1: 'VC-1',
	mpeg2: 'MPEG-2',
	mpeg4: 'MPEG-4',
	atmos: 'Atmos',
	truehd: 'TrueHD',
	'dts-x': 'DTS:X',
	'dts-hd.ma': 'DTS-HD MA',
	'dts-hd.hra': 'DTS-HD HRA',
	dts: 'DTS',
	ddp: 'DD+',
	eac3: 'DD+',
	dd: 'DD',
	ac3: 'DD',
	aac: 'AAC',
	flac: 'FLAC',
	pcm: 'PCM',
	mp3: 'MP3',
	opus: 'Opus',
	vorbis: 'Vorbis',
	wma: 'WMA'
};

const HASH_SOURCES: Record<string, string> = {
	rarbg_dump: 'RARBG',
	tpb: 'TPB',
	dmm: 'DMM',
	stremthru: 'StremThru',
	torrentio: 'Torrentio',
	eztv: 'EZTV',
	dht: 'DHT',
	rss: 'RSS',
	live_search: 'Live'
};

export const specLabel = (raw: string) => SPECS[raw.toLowerCase()] ?? raw;

export function hdrLabel(q: Record<string, unknown>): string {
	const dv = q.is_dolby_vision && 'DV';
	const base =
		(q.is_hdr10plus && 'HDR10+') ||
		(q.is_hdr10 && 'HDR10') ||
		(q.is_hlg && 'HLG') ||
		(q.is_hdr && !dv && 'HDR');
	return [dv, base].filter(Boolean).join(' ');
}

export function sourceLabel(indexer: string): string {
	const [, source] = indexer.split('hash_index:');
	return source ? (HASH_SOURCES[source] ?? source) : indexer;
}
