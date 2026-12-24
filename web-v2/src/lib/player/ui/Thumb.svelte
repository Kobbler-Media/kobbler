<script lang="ts">
	import type { ThumbnailEntry } from '../thumbnails.js';

	/** One preview picture, cut from its sheet and drawn to fill the width it is given. */
	let { entry }: { entry: ThumbnailEntry } = $props();
	let width = $state(0);
</script>

<span class="frame" bind:clientWidth={width} style:aspect-ratio="{entry.w} / {entry.h}">
	<span
		class="sheet"
		style:width="{entry.w}px"
		style:height="{entry.h}px"
		style:background-image="url('{entry.url}')"
		style:background-position="-{entry.x}px -{entry.y}px"
		style:transform="scale({width / entry.w})"
	></span>
</span>

<style>
	.frame {
		display: block;
		width: 100%;
		overflow: hidden;
	}
	.sheet {
		display: block;
		transform-origin: 0 0;
	}
</style>
