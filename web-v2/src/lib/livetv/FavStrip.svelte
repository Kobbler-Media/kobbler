<script lang="ts">
	import type { Fav } from './favs.js';
	import FavCard from './FavCard.svelte';

	/** Followed shows, on now first, then soonest; suggestions come after their own label. */
	let {
		favs,
		now,
		picked = null,
		onopen
	}: { favs: Fav[]; now: number; picked?: number | null; onopen: (f: Fav) => void } = $props();

	let strip = $state<HTMLDivElement>();
	let scrolled = $state(false);
	const firstSuggested = $derived(favs.findIndex((f) => f.suggested));

	$effect(() => {
		if (picked === null) return;
		const card = strip?.querySelector<HTMLElement>(`[data-fav="${picked}"]`);
		if (strip && card)
			strip.scrollTo({ left: card.offsetLeft - strip.offsetLeft - 60, behavior: 'smooth' });
	});
</script>

<div
	class={['strip', { scrolled }]}
	bind:this={strip}
	onscroll={() => (scrolled = (strip?.scrollLeft ?? 0) > 2)}
>
	{#each favs as f, i (f.programme.id)}
		{#if i === firstSuggested}<span class="label">For you</span>{/if}
		<FavCard fav={f} {now} picked={picked === i} data-fav={i} onclick={() => onopen(f)} />
	{/each}
</div>

<style>
	.strip {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 6px;
		height: 100%;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	.label {
		flex: none;
		padding: 0 10px 0 12px;
		color: var(--text-lo);
		font-size: 13px;
		font-weight: 600;
	}
	.label:first-child {
		padding-left: 0;
	}
	@media (min-width: 700px) {
		.scrolled {
			mask: linear-gradient(90deg, transparent, #0004 14px, #000b 34px, #000 56px);
		}
	}
</style>
