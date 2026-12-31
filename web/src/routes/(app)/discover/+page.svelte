<script lang="ts">
	import { onDestroy } from 'svelte';
	import { errorText } from '@koblibs/ui';
	import { goto, invalidateAll } from '$app/navigation';
	import type { DiscoverBrowse } from '#lib/api/discover.js';
	import { followScroll } from '#lib/home/settle.js';
	import BrowseRail from '#lib/library/BrowseRail.svelte';
	import ListToolbar from '#lib/library/list/ListToolbar.svelte';
	import { isFiltered, narrowedBy, urlQuery } from '#lib/library/list/query.js';
	import { browseTiles } from '#lib/media/browse.js';
	import { browseRows, type HomeRow } from '#lib/media/discover.js';
	import { link } from '#lib/shell/link.js';
	import type { Tile } from '#lib/media/tile.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { spotlight } from '#lib/state/spotlight.svelte.js';
	import EndTile from '#lib/ui/EndTile.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Rail from '#lib/ui/Rail.svelte';
	import SpotlightLayer from '#lib/ui/SpotlightLayer.svelte';

	let { data } = $props();

	/** Networks and studios come after this many rows, so posters show without scrolling. */
	const BEFORE_TILES = 2;

	let shown = $state.raw<DiscoverBrowse | null>(null);
	let failed = $state('');
	let waiting = $state(true);

	$effect(() => {
		let on = true;
		waiting = true;
		data.found.then(
			(found) => {
				if (!on) return;
				shown = found;
				failed = '';
				waiting = false;
			},
			(e) => {
				if (!on) return;
				failed = errorText(e, 'The lists did not load.');
				waiting = false;
			}
		);
		return () => (on = false);
	});

	const rows = $derived(shown ? browseRows(shown) : []);
	const first = $derived(rows[0]?.tiles[0]);
	let scrollY = $state(0);

	onDestroy(shell.runArtUnderBar());
	$effect(() => {
		if (first && !rows.some((r) => r.tiles.some((t) => t.key === spotlight.tile?.key)))
			spotlight.show(first);
	});

	// Touch fires the same pointer events while a row is being swiped.
	const canHover = matchMedia('(hover: hover)').matches;
	const focus = (t: Tile) => canHover && spotlight.request(t);
	const follow = followScroll({
		tiles: (key) => rows.find((r) => r.key === key)?.tiles ?? [],
		current: () => spotlight.tile?.key,
		point: (t) => spotlight.request(t),
		home: () => first && spotlight.request(first)
	});
	const filtered = $derived(isFiltered(data.state, data.spec));
	/** Films or shows alone is still browsing. */
	const browsing = $derived(narrowedBy(data.state, data.spec) === 0);
	const tiles = $derived(
		browseTiles(data.filters, auth.shown, data.state.filter as 'all' | 'movie' | 'tv')
	);
</script>

{#snippet rails(some: HomeRow[])}
	{#each some as row (row.key)}
		<div data-row={row.key}>
			<Rail title={row.title}>
				{#each row.tiles as tile (tile.key)}
					<div class="card"><PosterCard {tile} badge={row.badge} onfocusitem={focus} /></div>
				{/each}
				{#each row.ends ?? [] as end (end.href)}
					<EndTile href={end.href} label={end.label} />
				{/each}
			</Rail>
		</div>
	{/each}
{/snippet}

<svelte:head><title>Discover · kobbler</title></svelte:head>

<svelte:window bind:scrollY />
<SpotlightLayer scrim={scrollY > 160} quiet />

<div class="page" {@attach canHover ? undefined : follow}>
	<h1 class="sr-only">Discover</h1>
	<ListToolbar
		spec={data.spec}
		view={data.state}
		genres={tiles.genres}
		manage={auth.canManage}
		onchange={(next) => void goto(link('/discover', urlQuery(next, data.spec)), { reset: false })}
	/>

	<div class="rails">
		{#if browsing}<BrowseRail title="Genres" tiles={tiles.genres} />{/if}

		{#if failed}
			<div class="empty" role="alert">
				<p>{failed}</p>
				<button class="btn btn-quiet" onclick={() => void invalidateAll()}>Try again</button>
			</div>
		{:else if !shown}
			<div class="empty" role="status"><p>Loading titles…</p></div>
		{:else}
			<div class={['rows', { waiting }]} aria-busy={waiting}>
				{@render rails(browsing ? rows.slice(0, BEFORE_TILES) : rows)}
				{#if browsing}
					<BrowseRail title="Networks" tiles={tiles.networks} />
					<BrowseRail title="Studios" tiles={tiles.studios} />
					{@render rails(rows.slice(BEFORE_TILES))}
				{/if}
				{#if filtered && !rows.length && !waiting}
					<div class="empty">
						<p>No titles match.</p>
						<a class="btn btn-quiet" href={link('/discover')}>Clear filters</a>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	.page {
		--text-md: color-mix(in srgb, var(--text-hi) 86%, transparent);
		position: relative;
		padding-top: 4px;
	}
	.rails {
		--gutter: clamp(16px, 3vw, 40px);
		margin: 0 calc(-1 * var(--gutter)) 24px;
	}
	.card {
		flex: none;
		scroll-snap-align: start;
	}
	.rows {
		transition: opacity 0.15s;
	}
	.waiting {
		opacity: 0.5;
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
</style>
