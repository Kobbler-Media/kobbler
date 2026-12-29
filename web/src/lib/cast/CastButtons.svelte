<script lang="ts">
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import PlayButton from '#lib/player/ui/PlayButton.svelte';
	import { castState } from './state.svelte.js';

	let { live, size }: { live: boolean; size: number } = $props();
	const by = (seconds: number) => castState.seek((castState.media?.currentTime ?? 0) + seconds);
</script>

{#if !live}
	<button aria-label="Back 10 seconds" onclick={() => by(-10)}><RotateCcw size={22} /></button>
{/if}
<PlayButton playing={castState.media?.playing ?? false} {size} onclick={() => castState.toggle()} />
{#if !live}
	<button aria-label="Forward 30 seconds" onclick={() => by(30)}><RotateCw size={22} /></button>
{/if}

<style>
	button {
		display: grid;
		flex: none;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 50%;
	}
	button:hover {
		background: rgb(255 255 255 / 0.14);
	}
</style>
