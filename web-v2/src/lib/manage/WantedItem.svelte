<script lang="ts">
	import type { Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Art from '#lib/ui/Art.svelte';
	import { StatusPill, longpress, type Tone } from '@koblibs/ui';
	import { statusLabel, type WantedRow } from './wanted.js';
	import { ago } from './time.js';

	let {
		row,
		selecting,
		picked,
		onToggle,
		onLongPress,
		actions,
		children
	}: {
		row: WantedRow;
		selecting: boolean;
		picked: boolean;
		onToggle: () => void;
		onLongPress: () => void;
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
	const detail = $derived(row.download?.line || (row.updated ? `Updated ${ago(row.updated)}` : ''));
</script>

<li class="item" class:picked use:longpress={onLongPress}>
	{#if selecting}
		<button
			type="button"
			class="hit"
			aria-pressed={picked}
			aria-label="Select {row.title}"
			onclick={onToggle}
		></button>
		<span class="box" aria-hidden="true">
			{#if picked}<Check size={16} strokeWidth={3.5} />{/if}
		</span>
	{/if}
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
		{#if detail}<span class="detail">{detail}</span>{/if}
	</div>
	{#if actions && !selecting}<div class="acts">{@render actions()}</div>{/if}
	{#if children}<div class="extra">{@render children()}</div>{/if}
</li>

<style>
	.item {
		position: relative;
		display: grid;
		grid-template-columns: auto 40px minmax(0, 1fr) minmax(180px, 240px) auto;
		grid-template-areas: 'box art main status acts' '. . extra extra extra';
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
	.box {
		grid-area: box;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: var(--r1);
		border: 2px solid var(--text-lo);
		color: var(--on-action);
	}
	.picked .box {
		background: var(--action);
		border-color: var(--action);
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
			grid-template-columns: auto 40px minmax(0, 1fr) auto;
			grid-template-areas: 'box art main acts' 'box art status status' '. . extra extra';
			padding: 12px;
			gap: 6px 12px;
		}
		.title {
			white-space: normal;
		}
	}
</style>
