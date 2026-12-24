<script lang="ts">
	import { prefs } from '#lib/player/prefs.svelte.js';

	/** The last frame of the old channel, up until the new one has a picture. */
	let { showing, video }: { showing: boolean; video: HTMLVideoElement | undefined } = $props();
	let canvas = $state<HTMLCanvasElement>();
	let held = $state(false);

	export function hold() {
		if (!canvas || !video?.videoWidth) return;
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		canvas.getContext('2d')?.drawImage(video, 0, 0);
		held = true;
	}
	const FIT = { auto: 'contain', fit: 'contain', fill: 'cover', stretch: 'fill' };
</script>

<canvas
	bind:this={canvas}
	style:object-fit={FIT[prefs.aspect]}
	style:visibility={held && showing ? null : 'hidden'}
	aria-hidden="true"
></canvas>

<style>
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		background: black;
	}
</style>
