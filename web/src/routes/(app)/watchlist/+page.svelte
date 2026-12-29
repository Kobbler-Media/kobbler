<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { toasts } from '@koblibs/ui';
	import Rail from '#lib/ui/Rail.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import WideCard from '#lib/ui/WideCard.svelte';
	import Hideable from '#lib/home/Hideable.svelte';
	import { hideLabel, watchNextTarget, type HideTarget } from '#lib/home/hide.js';
	import { home } from '#lib/home/feed.svelte.js';
	import {
		addToWatchlist,
		removeFromWatchlist,
		type UpcomingItem,
		type WatchlistEntry
	} from '#lib/api/index.js';
	import { upcomingTiles, watchlistTiles } from '#lib/library/watchlist.js';
	import { watchNextTile } from '#lib/media/discover.js';
	import type { Tile } from '#lib/media/tile.js';

	let { data } = $props();

	// Kept while a reload is under way, so the row doesn't blink out and back.
	let upcoming = $state.raw<UpcomingItem[] | null>([]);
	$effect(() => {
		let current = true;
		void data.upcoming.then((u) => current && (upcoming = u));
		return () => (current = false);
	});

	const shown = (x: { tile: Tile }) => !home.hidden.has(x.tile.key);
	const ready = $derived(
		(home.discover?.watch_next ?? [])
			.map((w) => ({ tile: watchNextTile(w), target: watchNextTarget(w) }))
			.filter(shown)
	);
	const coming = $derived(upcomingTiles(upcoming ?? []).filter(shown));
	const listed = $derived(watchlistTiles(data.entries));

	const reload = async () => {
		await invalidate('kob:watchlist');
		await Promise.all([home.refresh(), data.upcoming]);
	};

	async function remove(e: WatchlistEntry) {
		try {
			await removeFromWatchlist(e.media_type, e.media_id);
			await reload();
			toasts.show(`Removed ${e.title} from your watchlist`, {
				action: {
					label: 'Undo',
					run: () =>
						void addToWatchlist(e.media_type, e.media_id)
							.then(reload)
							.catch((err) => toasts.error(`Could not put ${e.title} back`, err))
				}
			});
		} catch (err) {
			toasts.error(`Could not remove ${e.title}`, err);
		}
	}
</script>

{#snippet row(title: string, tiles: { tile: Tile; target: HideTarget }[])}
	<Rail {title}>
		{#each tiles as { tile, target } (tile.key)}
			<Hideable
				label={hideLabel(target, tile.title)}
				onhide={() => void home.hidden.hide(tile.key, target, tile.title, reload)}
			>
				<WideCard {tile} />
			</Hideable>
		{/each}
	</Rail>
{/snippet}

<svelte:head><title>Watchlist · kobbler</title></svelte:head>

<div class="wl">
	<header class="page-head"><h1>Watchlist</h1></header>
	{#if ready.length}{@render row('Ready to watch', ready)}{/if}
	{#if coming.length}{@render row('Coming up', coming)}{/if}
	{#if upcoming === null}
		<p class="note">What is coming up could not be loaded.</p>
	{/if}

	<section class="list" aria-labelledby="listed">
		<h2 id="listed">On your watchlist</h2>
		{#if listed.length}
			<ul class="poster-grid">
				{#each listed as { entry, tile } (tile.key)}
					<li>
						<Hideable
							label="Remove {entry.title} from your watchlist"
							onhide={() => void remove(entry)}
						>
							<PosterCard {tile} badge="none" />
						</Hideable>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="note in">Press Watchlist on any movie or show to keep it here.</p>
		{/if}
	</section>
</div>

<style>
	.wl {
		--gutter: clamp(16px, 2.4vw, 32px);
		padding: 24px 0 64px;
	}
	.page-head {
		padding: 0 var(--gutter);
		margin-bottom: 0;
	}
	.list {
		margin-top: 28px;
		padding: 0 var(--gutter);
	}
	h2 {
		font-size: var(--fs-xl);
		margin-bottom: 14px;
	}
	.note {
		margin: 24px var(--gutter) 0;
		color: var(--text-lo);
	}
	.note.in {
		margin: 0;
	}
	@media (max-width: 700px) {
		.wl {
			padding-top: 0;
		}
		.list {
			margin-top: 20px;
		}
		h2 {
			font-size: 19px;
			margin-bottom: 10px;
		}
	}
</style>
