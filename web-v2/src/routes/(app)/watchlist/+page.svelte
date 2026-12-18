<script lang="ts">
	import { invalidate } from '$app/navigation';
	import X from '@lucide/svelte/icons/x';
	import Rail from '#lib/ui/Rail.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import { addToWatchlist, removeFromWatchlist, type WatchlistEntry } from '#lib/api/index.js';
	import { watchlistRails } from '#lib/library/watchlist.js';
	import { toasts } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const rails = $derived(watchlistRails(data.entries));

	async function remove(e: WatchlistEntry) {
		try {
			await removeFromWatchlist(e.media_type, e.media_id);
			await invalidate('kob:watchlist');
			toasts.show(`Removed ${e.title} from your watchlist`, {
				action: {
					label: 'Undo',
					run: () =>
						void addToWatchlist(e.media_type, e.media_id)
							.then(() => invalidate('kob:watchlist'))
							.catch((err) => toasts.error(`Could not put ${e.title} back`, err))
				}
			});
		} catch (err) {
			toasts.error(`Could not remove ${e.title}`, err);
		}
	}
</script>

<svelte:head><title>Watchlist · kobbler</title></svelte:head>

<div class="wl">
	<header class="page-head"><h1>Watchlist</h1></header>
	{#each rails as r (r.type)}
		<Rail title={r.title}>
			{#each r.items as { entry, tile } (tile.key)}
				<div class="card">
					<PosterCard {tile} showStatus={false} />
					<button
						class="rm"
						aria-label="Remove {entry.title} from your watchlist"
						title="Remove"
						onclick={() => remove(entry)}
					>
						<X size={16} strokeWidth={2.6} />
					</button>
				</div>
			{/each}
		</Rail>
	{:else}
		<div class="empty">
			<h2>Nothing on your watchlist</h2>
			<p>Use Watchlist on any movie or show to keep it here for later.</p>
			<a class="btn btn-quiet" href={link('/')}>Browse Discover</a>
		</div>
	{/each}
</div>

<style>
	.wl {
		--gutter: clamp(16px, 3vw, 40px);
		padding: 24px 0 64px;
	}
	.page-head {
		padding: 0 var(--gutter);
		margin-bottom: 0;
	}
	.card {
		position: relative;
		flex: none;
		scroll-snap-align: start;
	}
	/* A 32px disc inside a 44px target. */
	.rm {
		position: absolute;
		top: 2px;
		right: 2px;
		width: var(--hit);
		height: var(--hit);
		padding: 6px;
		background-clip: content-box;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
		opacity: 0;
		transition: opacity 0.15s;
	}
	.card:hover .rm,
	.rm:focus-visible {
		opacity: 1;
	}
	@media (hover: none) {
		.rm {
			opacity: 1;
		}
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	.empty h2 {
		color: var(--text-hi);
	}
</style>
