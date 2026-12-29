<script lang="ts">
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';

	let {
		seconds,
		size = 26,
		onclick
	}: { seconds: number; size?: number; onclick: () => void } = $props();
	const back = $derived(seconds < 0);
</script>

<button
	class="icon-btn skip"
	aria-label="{back ? 'Back' : 'Forward'} {Math.abs(seconds)} seconds"
	{onclick}
>
	{#if back}<RotateCcw {size} strokeWidth={1.6} />{:else}<RotateCw {size} strokeWidth={1.6} />{/if}
	<span aria-hidden="true">{Math.abs(seconds)}</span>
</button>

<style>
	.skip {
		position: relative;
	}
	span {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-size: var(--fs-xs);
		font-weight: 700;
		padding-top: 1px;
	}
</style>
