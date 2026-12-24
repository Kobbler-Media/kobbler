<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { LivetvTint } from '#lib/api/types.js';
	import { tintVars } from '#lib/livetv/tint.js';

	/** One row of a list over the picture: whose it is, and a card in the colours of its art. */
	let {
		mark,
		art,
		title,
		sub,
		tint,
		now = false,
		picked = false,
		empty = false,
		dim = false,
		progress = null,
		onclick,
		onfocus
	}: {
		mark?: Snippet;
		art: string | null;
		title: Snippet;
		sub: Snippet;
		tint: LivetvTint | null;
		/** The one playing. */
		now?: boolean;
		picked?: boolean;
		/** Nothing known about it. */
		empty?: boolean;
		dim?: boolean;
		progress?: number | null;
		onclick?: () => void;
		onfocus?: () => void;
	} = $props();
	let failed = $state<string | null>(null);
</script>

<button
	class={['row', { now, picked, bare: empty, dim }]}
	style={tintVars(tint)}
	data-row
	data-now={now || undefined}
	aria-current={now || undefined}
	{onclick}
	{onfocus}
	onpointerenter={(e) => e.pointerType === 'mouse' && onfocus?.()}
>
	{#if mark}<span class="mark">{@render mark()}</span>{/if}
	<span class="card">
		{#if art && art !== failed}
			<img src={art} alt="" loading="lazy" decoding="async" onerror={() => (failed = art)} />
		{/if}
		<span class="text">
			<b>{@render title()}</b>
			<small>{@render sub()}</small>
		</span>
		{#if progress !== null}
			<span class="progress"><span style:width="{progress}%"></span></span>
		{/if}
	</span>
</button>

<style>
	.row {
		--row-h: 70px;
		--own-w: 86px;
		position: relative;
		display: flex;
		align-items: center;
		width: 100%;
		height: var(--row-h);
		margin-bottom: 6px;
		text-align: left;
		/* Hundreds of channels: rows out of sight cost nothing to draw. */
		content-visibility: auto;
		contain-intrinsic-height: var(--row-h);
	}
	.row:focus {
		outline: none;
	}
	.mark {
		display: flex;
		flex: none;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		--mark-w: 100%;
		width: var(--own-w);
		padding-right: 12px;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.15;
		text-align: center;
	}
	:global(.phone) .row {
		--own-w: 56px;
	}
	:global(.phone) .mark {
		padding-right: 8px;
	}
	.mark :global(small) {
		color: var(--text-lo);
		font-size: 12px;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}
	.card {
		position: relative;
		display: flex;
		flex: 1;
		align-items: center;
		min-width: 0;
		height: 100%;
		overflow: clip;
		border-radius: 10px;
		background: hsl(var(--h) var(--s) 20%);
	}
	.now .card {
		background: hsl(var(--h) var(--s) 29%);
	}
	.picked .card,
	.row:focus-visible .card {
		background: hsl(var(--h) var(--s) 36%);
	}
	.picked .card::after,
	.row:focus-visible .card::after {
		position: absolute;
		inset: 0;
		border: 3px solid var(--text-hi);
		border-radius: inherit;
		content: '';
	}
	.bare .card {
		border: 1px dashed #5a5245;
		background: none;
	}
	.bare.picked .card,
	.bare:focus-visible .card {
		border-color: transparent;
	}
	.dim {
		color: var(--text-lo);
	}
	img {
		flex: none;
		height: 100%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
	}
	.text {
		flex: 1;
		min-width: 0;
		padding: 0 14px;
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
		margin-right: 4px;
		vertical-align: -1.5px;
		color: var(--action);
	}
	small {
		display: block;
		overflow: hidden;
		color: color-mix(in srgb, white 66%, transparent);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	small :global(em) {
		color: #ffa27c;
		font-style: normal;
		font-weight: 600;
	}
	.progress {
		position: absolute;
		inset: auto 0 0;
		height: 3px;
		background: color-mix(in srgb, white 18%, transparent);
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
	:global(.phone) .row {
		--row-h: 60px;
		--mark-w: 54px;
		margin-bottom: 5px;
	}
	:global(.phone) .mark {
		padding-right: 8px;
		font-size: 12px;
	}
	:global(.phone) img {
		width: 58px;
		aspect-ratio: auto;
	}
	:global(.phone) .text {
		padding: 0 9px;
	}
	:global(.phone) b {
		font-size: 13.5px;
		line-height: 1.18;
	}
	:global(.phone) small {
		font-size: 12.5px;
	}
</style>
