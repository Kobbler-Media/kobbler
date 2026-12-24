<script lang="ts">
	import { useLayout } from '#lib/player/ui/layout.svelte.js';
	import ChannelRow from './ChannelRow.svelte';
	import { rowAt, type LiveRow } from './liveRows.js';
	import { PREVIEW_MS, type Surf } from './surf.svelte.js';

	/** The channel about to be tuned, between its neighbours. */
	let { surf, current, now }: { surf: Surf<LiveRow>; current: string; now: number } = $props();
	const layout = useLayout();
	const around = $derived(surf.around);
</script>

{#snippet near(r: LiveRow | null)}
	{#if r}
		<div class="near"><ChannelRow row={rowAt(r, now)} {now} current={r.id === current} /></div>
	{/if}
{/snippet}

<div class="card" role="status">
	{#if surf.typed}<p class="typed">{surf.typed}</p>{/if}
	{#if surf.target}
		{const to = $derived(surf.target)}
		{@render near(around.above)}
		<div class="to">
			<ChannelRow
				row={rowAt(to, now)}
				{now}
				current={to.id === current}
				picked
				full
				onclick={() => surf.watchNow()}
			/>
		</div>
		{#key to.id + surf.typed}
			<div class="wait"><i style:animation-duration="{PREVIEW_MS}ms"></i></div>
		{/key}
		<p>Changing channel when the bar runs out</p>
		{@render near(around.below)}
		<p class="keys">
			{#if layout.phone}Tap to watch now, or tap the picture to stay
			{:else}<b>Enter</b> Watch now <b>Esc</b> Stay here{/if}
		</p>
	{/if}
</div>

<style>
	.card {
		position: absolute;
		top: 50%;
		left: var(--left);
		z-index: 4;
		width: min(560px, calc(100% - 2 * var(--side)));
		transform: translateY(-50%);
	}
	.near {
		width: 86%;
		opacity: 0.62;
		pointer-events: none;
	}
	.to :global(.row) {
		--row-h: 112px;
	}
	.typed {
		margin-bottom: 8px;
		font: 700 34px var(--font-display);
		font-variant-numeric: tabular-nums;
	}
	.wait {
		height: 5px;
		margin: 4px 0 0 86px;
		overflow: hidden;
		border-radius: 3px;
		background: rgb(255 255 255 / 0.2);
	}
	.wait i {
		display: block;
		height: 100%;
		background: var(--acc-live);
		transform-origin: left;
		animation: run linear forwards;
	}
	@keyframes run {
		to {
			transform: scaleX(0);
		}
	}
	p {
		margin: 6px 0 10px 86px;
		font-weight: 600;
	}
	.typed {
		margin-top: 0;
	}
	.keys {
		color: var(--text-md);
		font-weight: 500;
	}
	.keys b {
		color: var(--text-hi);
	}
	.keys b + b {
		margin-left: 14px;
	}
	:global(.phone) .card {
		width: min(460px, calc(100% - 2 * var(--side)));
	}
	:global(.phone) .to :global(.row) {
		--row-h: 78px;
	}
	:global(.phone) .near :global(.row) {
		--row-h: 52px;
	}
	:global(.phone) .wait {
		margin-left: 56px;
	}
	:global(.phone) p {
		margin: 3px 0 5px 56px;
		font-size: 13.5px;
	}
</style>
