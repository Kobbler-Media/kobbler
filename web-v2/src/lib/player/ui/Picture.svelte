<script lang="ts">
	import type { CuePlacement, FrameRect, PictureArea } from '../pictureCrop.js';
	import {
		cropArea,
		cuePlacement,
		frameStyle,
		resolveFit,
		videoFrameRect
	} from '../pictureCrop.js';
	import { prefs } from '../prefs.svelte.js';
	import { useLayout } from './layout.svelte.js';

	/** The video, shaped the way the viewer likes it. */
	let {
		video = $bindable(),
		width,
		height,
		area = null,
		subtitles = null,
		brightness,
		oncues
	}: {
		video: HTMLVideoElement | undefined;
		/** The video's own size. */
		width: number;
		height: number;
		/** What of it is picture and not black bar. */
		area?: PictureArea | null;
		/** The format of the subtitles showing. */
		subtitles?: string | null;
		brightness: number;
		/** Where subtitles sit when the bars are cut off. */
		oncues?: (at: CuePlacement | null) => void;
	} = $props();

	const layout = useLayout();
	const crop = $derived(prefs.trimBars ? cropArea(area, subtitles) : null);
	const fit = $derived(
		resolveFit(
			prefs.aspect,
			width * (crop?.width ?? 1),
			height * (crop?.height ?? 1),
			layout.width,
			layout.height
		)
	);
	const frame = $derived<FrameRect | null>(
		crop ? videoFrameRect(fit, width, height, layout.width, layout.height, crop) : null
	);
	$effect(() => {
		oncues?.(frame && cuePlacement(frame, layout.width, layout.height));
	});
	$effect(() => {
		if (!video) return;
		video.volume = prefs.volume;
		video.muted = prefs.muted;
	});
</script>

<video
	bind:this={video}
	class={{ framed: !!frame }}
	style={frame ? frameStyle(frame) : undefined}
	style:object-fit={frame ? undefined : fit}
	style:filter={brightness < 1 ? `brightness(${brightness})` : undefined}
	playsinline
></video>

<style>
	video {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		background: black;
	}
	.framed {
		inset: auto;
		max-width: none;
	}
	video::cue {
		font-family: var(--font);
		font-size: clamp(18px, 2.2vw, 32px);
		background: transparent;
		text-shadow:
			0 2px 6px rgba(0, 0, 0, 0.9),
			0 0 2px black;
	}
</style>
