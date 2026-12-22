<script lang="ts">
	import type { Snippet } from 'svelte';
	import Art from '#lib/ui/Art.svelte';
	import SelectDot from '#lib/ui/SelectDot.svelte';
	import { StatusPill, longpress, type Tone } from '@koblibs/ui';
	import { statusLabel, type WantedRow } from './wanted.js';
	import { ago } from './time.js';

	let {
		row,
		selecting,
		picked,
		onToggle,
		actions,
		children
	}: {
		row: WantedRow;
		/** Something in the list is selected, so a tap anywhere on a row picks it. */
		selecting: boolean;
		picked: boolean;
		onToggle: (shift: boolean) => void;
		actions?: Snippet;
		children?: Snippet;
	} = $props();

	const tone = $derived<Tone>(
		row.state === 'downloading'
			? 'busy'
			: row.state === 'upgrade'
				? 'want'
				: row.wantStatus === 'search_failed'
					? 'bad'
					: 'quiet'
	);
</script>

<li class={['item selectable', { picked }]} {@attach longpress(() => onToggle(false))}>
	{#if selecting}
		<button
			type="button"
			class="hit"
			tabindex="-1"
			aria-hidden="true"
			onclick={(e) => onToggle(e.shiftKey)}
		></button>
	{/if}
	<SelectDot checked={picked} active={selecting} label={row.title} ontoggle={onToggle} />
	<span class="thumb"><Art src={row.art} alt="" seed={row.title} /></span>
	<div class="main">
		{#if row.href && !selecting}<a class="title" href={row.href}>{row.title}</a>{:else}<span
				class="title"
			>
				{row.title}
			</span>{/if}
		<span class="sub">{row.sub}</span>
	</div>
	<div class="status">
		<StatusPill label={statusLabel(row)} {tone} />
		{#if row.download?.pct != null}
			<span class="bar" aria-hidden="true"><span style:width="{row.download.pct}%"></span></span>
		{/if}
		{#if row.download?.line}
			<span class="detail">{row.download.line}</span>
		{:else if row.updated}
			<span class="detail when">Updated {ago(row.updated)}</span>
		{/if}
	</div>
	{#if actions && !selecting}<div class="acts">{@render actions()}</div>{/if}
	{#if children}<div class="extra">{@render children()}</div>{/if}
</li>

<style>
	.item {
		position: relative;
		display: grid;
		grid-template-columns: 40px minmax(0, 1fr) minmax(180px, 240px) auto;
		grid-template-areas: 'art main status acts' '. extra extra extra';
		align-items: center;
		gap: 4px 16px;
		min-height: 84px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--line-soft);
		-webkit-touch-callout: none;
	}
	.item:hover {
		background: color-mix(in srgb, var(--elev1) 70%, transparent);
	}
	.item.picked {
		background: color-mix(in srgb, var(--action) 14%, transparent);
	}
	.hit {
		position: absolute;
		inset: 0;
		z-index: 1;
		width: 100%;
		border-radius: 0;
	}
	/* Centred on the cover. */
	.item > :global(.dot) {
		top: 20px;
		left: 14px;
	}
	.thumb {
		grid-area: art;
		display: block;
		width: 40px;
		aspect-ratio: 2 / 3;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.main {
		grid-area: main;
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.title {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a.title:hover {
		color: var(--action);
	}
	.sub,
	.detail {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.status {
		grid-area: status;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		min-width: 0;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.bar {
		display: block;
		align-self: stretch;
		height: 4px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-down);
	}
	.detail {
		font-weight: 400;
	}
	.acts {
		grid-area: acts;
		display: flex;
		gap: 4px;
		align-items: center;
	}
	.extra {
		grid-area: extra;
		min-width: 0;
	}
	@media (max-width: 699px) {
		.item {
			grid-template-columns: 40px minmax(0, 1fr) auto;
			grid-template-areas: 'art main acts' 'art status acts' '. extra extra';
			padding: 10px 0;
			gap: 4px 12px;
		}
		.item > :global(.dot) {
			top: 18px;
			left: -2px;
		}
		.main {
			gap: 2px;
		}
		.status {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: 4px 8px;
		}
		.status > :global(:first-child) {
			min-height: 0;
			padding: 0;
			border: 0;
			background: none;
			line-height: 18px;
		}
		.bar {
			flex: 1 1 100%;
		}
		.when {
			display: none;
		}
	}
</style>
