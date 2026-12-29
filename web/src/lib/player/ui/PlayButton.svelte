<script lang="ts">
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';

	let {
		playing,
		onclick,
		size = 52
	}: { playing: boolean; onclick: () => void; size?: number } = $props();
</script>

<button aria-label={playing ? 'Pause' : 'Play'} style:--size="{size}px" {onclick}>
	{#if playing}<Pause size={24} fill="currentColor" />{:else}<Play
			size={24}
			fill="currentColor"
		/>{/if}
</button>

<style>
	button {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--size);
		height: var(--size);
		border-radius: 50%;
		background: var(--text-hi);
		color: var(--bg);
	}
</style>
