<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { bundleTitle, faceOf, isBundle } from './bundle.js';
	import { follows } from './follows.svelte.js';
	import { airState, clock, duration, progress } from './guide.js';
	import type { LaneCard } from './lane.js';
	import { tintVars } from './tint.js';

	let {
		card,
		now,
		dim,
		onclick
	}: { card: LaneCard; now: number; dim: boolean; onclick: () => void } = $props();

	const item = $derived(card.item);
	const air = $derived(airState(item, now));
	const face = $derived(faceOf(item));
	const many = $derived(isBundle(item));
</script>

<button
	class={['card', air, { dim }]}
	style="{tintVars(face.tint)};left:{card.left}px;width:{card.width}px"
	{onclick}
>
	{#if card.art}<img src={face.image} alt="" loading="lazy" decoding="async" />{/if}
	<span class="tx">
		<b>
			{#if item.shows.some((s) => s.recording)}<span class="rec" title="Set to record"></span>{/if}
			{#if item.shows.some((s) => follows.has(s.title))}
				<Star size={14} fill="currentColor" aria-label="Following" />
			{/if}
			{bundleTitle(item.shows)}
		</b>
		<small>
			{air === 'live' ? `${duration(item.end - now)} left` : clock(item.start)}{many
				? `, ${item.shows.length} short shows`
				: ''}
		</small>
	</span>
	{#if air === 'live'}
		<span class="prog"><span style:width="{progress(item, now)}%"></span></span>
	{/if}
</button>

<style>
	.card {
		position: absolute;
		top: 0;
		display: flex;
		align-items: center;
		height: 100%;
		border-radius: 12px;
		overflow: clip;
		background: hsl(var(--h) var(--s) var(--tint-idle));
		text-align: left;
	}
	.card:focus-visible {
		outline-offset: -3px;
	}
	.live {
		background: hsl(var(--h) var(--s) var(--tint-card));
	}
	.past {
		opacity: 0.5;
	}
	.dim {
		opacity: 0.16;
	}
	img {
		flex: none;
		height: 100%;
		aspect-ratio: 4 / 3;
		object-fit: cover;
	}
	.tx {
		flex: 1;
		min-width: 0;
		padding: 0 12px;
	}
	b {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		font-size: 14.5px;
		font-weight: 600;
		line-height: 1.22;
	}
	b :global(svg) {
		display: inline;
		margin-right: 2px;
		vertical-align: -1px;
		color: var(--acc-home);
	}
	small {
		display: block;
		overflow: hidden;
		color: var(--on-tint);
		font-size: 13px;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-variant-numeric: tabular-nums;
	}
	.rec {
		display: inline-block;
		width: 9px;
		height: 9px;
		margin-right: 5px;
		border-radius: 50%;
		background: var(--err);
	}
	.prog {
		position: absolute;
		inset: auto 0 0;
		height: 3px;
		background: var(--progress-track);
	}
	.prog span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
</style>
