import type { PlaybackMethod } from '#lib/api/types.js';

export function resolutionLabel(height: number): string | null {
	if (height <= 0) return null;
	if (height >= 2000) return '4K';
	if (height >= 1000) return '1080p';
	if (height >= 700) return '720p';
	return `${height}p`;
}

const METHOD: Record<PlaybackMethod, { label: string; why: string }> = {
	direct_play: { label: 'Direct', why: 'Playing the original file' },
	remux: { label: 'Direct stream', why: 'Original video and audio, repackaged for this browser' },
	audio_transcode: {
		label: 'Audio transcoding',
		why: "This browser can't play the original audio, so the server converts it"
	},
	video_transcode: {
		label: 'Transcoding',
		why: "This browser can't play the original video, so the server converts it"
	}
};

export function qualityChip(
	method: PlaybackMethod,
	height: number,
	live: boolean
): { label: string; title: string } {
	const m = METHOD[method] ?? METHOD.video_transcode;
	const res = resolutionLabel(height);
	return {
		label: [res, live ? 'Live' : m.label].filter(Boolean).join(' · '),
		title: m.why
	};
}
