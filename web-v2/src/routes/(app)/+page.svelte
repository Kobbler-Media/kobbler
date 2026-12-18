<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import Hero from '#lib/ui/Hero.svelte';
	import Rail from '#lib/ui/Rail.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import WideCard from '#lib/ui/WideCard.svelte';
	import EndTile from '#lib/ui/EndTile.svelte';
	import SpotlightLayer from '#lib/ui/SpotlightLayer.svelte';
	import WeekStrip from '#lib/ui/WeekStrip.svelte';
	import { homeRows } from '#lib/media/discover.js';
	import Hideable from '#lib/home/Hideable.svelte';
	import { hideLabel, hideTargets } from '#lib/home/hide.js';
	import { HiddenTiles } from '#lib/home/hidden.svelte.js';
	import { spotlight } from '#lib/state/spotlight.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';
	import type { Tile } from '#lib/media/tile.js';

	let { data } = $props();
	let scrollY = $state(0);
	let heroH = $state(0);

	// The bar turns solid once the hero's text would slide under it.
	$effect(() => {
		if (heroH) shell.solidAfter = Math.max(120, heroH - 280);
	});

	const hidden = new HiddenTiles();
	const targets = $derived(hideTargets(data.discover));
	const rows = $derived(
		homeRows(data.discover)
			.map((r) => ({ ...r, tiles: r.tiles.filter((t) => !hidden.has(t.key)) }))
			.filter((r) => r.tiles.length)
	);
	const first = $derived(
		rows.find((r) => r.key !== 'up-next' && r.key !== 'recent')?.tiles[0] ?? rows[0]?.tiles[0]
	);

	$effect(() => {
		if ((!spotlight.tile || hidden.has(spotlight.tile.key)) && first) spotlight.set(first);
	});

	shell.overArt = true;
	shell.title = spotTitle as Snippet;
	onDestroy(() => {
		shell.reset();
		spotlight.set(null);
	});

	const focus = (t: Tile) => spotlight.request(t);
	const seeAll: Record<string, string> = {
		recent: link('/library'),
		'up-next': link('/watchlist')
	};
</script>

{#snippet card(tile: Tile, shape: 'wide' | 'poster', showStatus: boolean)}
	{#if shape === 'wide'}
		<WideCard {tile} onfocusitem={focus} />
	{:else}
		<PosterCard {tile} {showStatus} onfocusitem={focus} />
	{/if}
{/snippet}

{#snippet spotTitle()}
	{#if spotlight.tile}
		<span class="bar-title">
			{#if spotlight.tile.logo}<img src={spotlight.tile.logo} alt="" />{/if}
			<span>{spotlight.tile.title}</span>
		</span>
	{/if}
{/snippet}

<svelte:head><title>Discover · kobbler</title></svelte:head>
<svelte:window bind:scrollY />

<SpotlightLayer scrim={scrollY > Math.max(200, heroH - 200)} />

<div class="home">
	{#if spotlight.tile}
		<div bind:clientHeight={heroH}>
			<Hero
				tile={spotlight.tile}
				secondary={spotlight.tile.spot?.action?.label !== 'More info'
					? { label: 'More info', href: spotlight.tile.href }
					: undefined}
			/>
		</div>
	{/if}

	{#if rows.length === 0}
		<div class="empty">
			<h2>Nothing here yet</h2>
			<p>Add a media folder in Settings, or turn on discovery lists, and this page fills up.</p>
		</div>
	{/if}

	{#each rows as row, i (row.key)}
		<Rail title={row.title}>
			{#each row.tiles as tile (tile.key)}
				{@const target = targets.get(tile.key)}
				{#if target}
					<Hideable
						label={hideLabel(target, tile.title)}
						onhide={() => void hidden.hide(tile.key, target, tile.title)}
					>
						{@render card(tile, row.shape, row.showStatus)}
					</Hideable>
				{:else}
					{@render card(tile, row.shape, row.showStatus)}
				{/if}
			{/each}
			{#if seeAll[row.key]}
				<EndTile href={seeAll[row.key]} shape={row.shape} />
			{/if}
		</Rail>
		{#if i === 0 && data.calendar.length}
			<WeekStrip items={data.calendar} />
		{/if}
	{/each}
</div>

<style>
	.home {
		position: relative;
		--gutter: clamp(16px, 2.4vw, 32px);
		padding-bottom: 64px;
	}
	.empty {
		margin: 40px var(--gutter);
		padding: 40px;
		border-radius: var(--r4);
		background: color-mix(in srgb, var(--bg) 70%, transparent);
		text-align: center;
	}
	.empty p {
		color: var(--text-md);
		margin-top: 8px;
	}
	.bar-title {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 650;
	}
	.bar-title img {
		max-height: 28px;
		max-width: 140px;
		object-fit: contain;
	}
	.bar-title img + span {
		display: none;
	}
</style>
