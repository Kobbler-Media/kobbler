<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import StarPicker from './StarPicker.svelte';
	import { STARS, ratingTone } from '#lib/media/rating.js';

	let {
		community,
		scale,
		count,
		mine,
		onrate,
		rating = $bindable(false)
	}: {
		community?: number | null;
		scale: number;
		count?: number | null;
		mine?: number | null;
		onrate?: (stars: number | null) => void;
		/** The stars to pick from are out. */
		rating?: boolean;
	} = $props();

	const tone = $derived(ratingTone(community, scale));
	let root = $state<HTMLElement>();
	const label = $derived(
		[
			community != null
				? `Rated ${community.toFixed(1)} out of ${scale}${count ? ` by ${count.toLocaleString()} people` : ''}`
				: null,
			mine ? `you gave it ${mine} of ${STARS}` : null
		]
			.filter(Boolean)
			.join(', ')
	);
</script>

<svelte:window
	onpointerdown={(e) => {
		if (rating && !root?.contains(e.target as Node)) rating = false;
	}}
	onkeydown={(e) => {
		if (rating && e.key === 'Escape') rating = false;
	}}
/>

{#if community != null || onrate}
	<div class="rating" bind:this={root}>
		{#snippet score()}
			<Star size={16} class="star {tone ?? ''}" /><span class="score">{community?.toFixed(1)}</span>
		{/snippet}
		{#snippet face()}
			{#if community != null}{@render score()}{:else}<Star size={16} class="star" /><span
					class="score muted"
				>
					Rate it
				</span>{/if}
			{#if mine}<span class="mine-dot" aria-hidden="true"></span>{/if}
		{/snippet}
		{#if onrate}
			<button
				class="chip"
				aria-label="{label || 'Not rated yet'}. Rate it"
				aria-expanded={rating}
				onclick={() => (rating = !rating)}
			>
				{@render face()}
			</button>
		{:else}
			<span class="chip" aria-label={label}>{@render face()}</span>
		{/if}
		{#if rating && onrate}
			<StarPicker
				{mine}
				onrate={(n) => {
					onrate(n);
					rating = false;
				}}
			/>
		{/if}
	</div>
{/if}

<style>
	.rating {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.chip {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 12px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--text-hi) 8%, transparent);
		color: var(--text-hi);
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	button.chip:hover {
		background: color-mix(in srgb, var(--text-hi) 14%, transparent);
	}
	/* Drawn small; the ::after pads the target out to --hit. */
	button.chip::after {
		content: '';
		position: absolute;
		inset: calc((var(--hit) - 100%) / -2) 0;
	}
	.chip :global(.star) {
		color: var(--text-lo);
		fill: currentColor;
	}
	.chip :global(.star.high) {
		color: var(--ok);
	}
	.chip :global(.star.mid) {
		color: var(--warn);
	}
	.chip :global(.star.low) {
		color: var(--danger);
	}
	.score.muted {
		color: var(--text-lo);
		font-weight: 600;
	}
	.mine-dot {
		width: 6px;
		height: 6px;
		border-radius: 3px;
		background: var(--action);
	}
</style>
