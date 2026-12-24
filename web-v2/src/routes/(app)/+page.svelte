<script lang="ts">
	import { onDestroy } from 'svelte';
	import Hero from '#lib/ui/Hero.svelte';
	import Rail from '#lib/ui/Rail.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import WideCard from '#lib/ui/WideCard.svelte';
	import EndTile from '#lib/ui/EndTile.svelte';
	import SpotlightLayer from '#lib/ui/SpotlightLayer.svelte';
	import WeekStrip from '#lib/ui/WeekStrip.svelte';
	import { opening, type HomeRow } from '#lib/media/discover.js';
	import { firstSteps, homePage } from '#lib/home/rows.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import Hideable from '#lib/home/Hideable.svelte';
	import { hideLabel, hideTargets } from '#lib/home/hide.js';
	import { home } from '#lib/home/feed.svelte.js';
	import { followScroll } from '#lib/home/settle.js';
	import { stillToCome } from '#lib/manage/calendar.js';
	import { spotlight } from '#lib/state/spotlight.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import type { Tile } from '#lib/media/tile.js';

	let scrollY = $state(0);
	let heroH = $state(0);

	const targets = $derived(home.discover ? hideTargets(home.discover) : new Map());
	const rows = $derived(
		(home.discover ? homePage(home.discover, home.onAir, auth.menu) : [])
			.map((r) => ({ ...r, tiles: r.tiles.filter((t) => !home.hidden.has(t.key)) }))
			.filter((r) => r.tiles.length)
	);
	const week = $derived(home.calendar && stillToCome(home.calendar));
	const first = $derived(opening(rows));
	// Looked up again in the rows, so a refresh updates it and a tile that has left gives way. One
	// title can sit in two rows; the eyebrow tells which of them was pointed at.
	const hero = $derived.by(() => {
		const on = spotlight.tile;
		if (!on) return undefined;
		const same = rows.flatMap((r) => r.tiles.filter((t) => t.key === on.key));
		return same.find((t) => t.spot?.eyebrow === on.spot?.eyebrow) ?? same[0];
	});

	$effect(() => {
		if (!hero && first) spotlight.show(first);
	});

	onDestroy(shell.runArtUnderBar());

	// Touch fires the same pointer events while a row is being swiped.
	const canHover = matchMedia('(hover: hover)').matches;
	const focus = (t: Tile) => canHover && spotlight.request(t);
	const follow = followScroll({
		tiles: (key) => rows.find((r) => r.key === key)?.tiles ?? [],
		current: () => spotlight.tile?.key,
		point: (t) => spotlight.request(t),
		home: () => first && spotlight.request(first)
	});
</script>

{#snippet card(tile: Tile, row: HomeRow, eager: boolean)}
	{#if row.shape === 'wide'}
		<WideCard {tile} {eager} onfocusitem={focus} />
	{:else}
		<PosterCard
			{tile}
			badge={row.badge}
			covers={row.covers}
			{eager}
			titles="hover"
			onfocusitem={focus}
		/>
	{/if}
{/snippet}

<svelte:head><title>Home · kobbler</title></svelte:head>
<svelte:window bind:scrollY />

<SpotlightLayer scrim={scrollY > Math.max(200, heroH - 200)} />

<div class="home" {@attach canHover ? undefined : follow}>
	{#if hero}
		<div bind:clientHeight={heroH}>
			<Hero tile={hero} />
		</div>
	{/if}

	{#if rows.length === 0}
		<div class="empty">
			<h2>Nothing here yet</h2>
			<p>{firstSteps(auth.shown)}</p>
		</div>
	{/if}

	{#each rows as row, i (row.key)}
		<div class={{ later: i > 0 }} data-row={row.key}>
			<Rail title={row.title}>
				{#each row.tiles as tile, n (tile.key)}
					{const target = $derived(targets.get(tile.key))}
					{const eager = $derived(i === 0 && n < 8)}
					{#if target}
						<Hideable
							label={hideLabel(target, tile.title)}
							onhide={() =>
								void home.hidden.hide(tile.key, target, tile.title, () => home.refresh())}
						>
							{@render card(tile, row, eager)}
						</Hideable>
					{:else}
						{@render card(tile, row, eager)}
					{/if}
				{/each}
				{#each row.ends ?? [] as end (end.href)}
					<EndTile href={end.href} label={end.label} />
				{/each}
			</Rail>
		</div>
		{#if i === 0}
			{#if !week}
				<div class="week-space"></div>
			{:else if week.length}
				<WeekStrip items={week} />
			{/if}
		{/if}
	{/each}
</div>

<style>
	.home {
		position: relative;
		--gutter: clamp(16px, 2.4vw, 32px);
		padding-bottom: 64px;
	}
	/* Rows below the fold are skipped until they come near. */
	.later {
		content-visibility: auto;
		contain-intrinsic-height: auto 330px;
	}
	.week-space {
		height: 184px;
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
</style>
