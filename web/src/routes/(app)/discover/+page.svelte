<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { goto, invalidateAll } from '$app/navigation';
	import type { DiscoverBrowse } from '#lib/api/discover.js';
	import BrowseRail from '#lib/library/BrowseRail.svelte';
	import ListToolbar from '#lib/library/list/ListToolbar.svelte';
	import { isFiltered, narrowedBy, urlQuery } from '#lib/library/list/query.js';
	import { browseTiles } from '#lib/media/browse.js';
	import { browseRows, type HomeRow } from '#lib/media/discover.js';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import EndTile from '#lib/ui/EndTile.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Rail from '#lib/ui/Rail.svelte';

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
	const filtered = $derived(isFiltered(data.state, data.spec));
	/** Films or shows alone is still browsing. */
	const browsing = $derived(narrowedBy(data.state, data.spec) === 0);
	const tiles = $derived(
		browseTiles(data.filters, auth.shown, data.state.filter as 'all' | 'movie' | 'tv')
	);
</script>

{#snippet rails(some: HomeRow[])}
	{#each some as row (row.key)}
		<Rail title={row.title}>
			{#each row.tiles as tile (tile.key)}
				<div class="card"><PosterCard {tile} badge={row.badge} /></div>
			{/each}
			{#each row.ends ?? [] as end (end.href)}
				<EndTile href={end.href} label={end.label} />
			{/each}
		</Rail>
	{/each}
{/snippet}

<svelte:head><title>Discover · kobbler</title></svelte:head>

<div class="page">
	<h1 class="sr-only">Discover</h1>
	<ListToolbar
		spec={data.spec}
		view={data.state}
		genres={data.filters.genres.map((name) => ({ name }))}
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
		padding-top: 4px;
	}
	.rails {
		--gutter: clamp(16px, 3vw, 40px);
		margin: -8px calc(-1 * var(--gutter)) 24px;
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
