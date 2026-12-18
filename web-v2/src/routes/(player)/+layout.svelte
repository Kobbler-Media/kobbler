<script lang="ts">
	import { onMount } from 'svelte';
	import { cleanup, ensureStream } from '#lib/state/events.svelte.js';

	let { children } = $props();

	// The player listens for skip segments and other devices' progress.
	onMount(() => {
		ensureStream(true);
		return cleanup;
	});
</script>

<svelte:head><meta name="theme-color" content="black" /></svelte:head>

<div class="stage">
	{@render children()}
</div>

<style>
	.stage {
		position: fixed;
		inset: 0;
		background: black;
		overflow: hidden;
	}
</style>
