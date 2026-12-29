import type Hls from 'hls.js';

let modulePromise: Promise<typeof Hls> | null = null;

// The light build drops alternate audio, subtitle renditions, EME and CMCD. Every playlist
// is ffmpeg output from this server with one muxed rendition and subtitles served apart,
// so none of those are needed, and the full build alone was over 500 kB.
export function loadHls(): Promise<typeof Hls> {
	modulePromise ??= import('hls.js/light').then((m) => m.default);
	return modulePromise;
}
