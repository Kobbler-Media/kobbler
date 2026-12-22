<script lang="ts">
	import { addToWatchlist, unwantMovie, updateMovieWatchState, wantMovie } from '#lib/api/index.js';
	import type { Movie } from '#lib/api/types.js';
	import AddTitleDialog from '#lib/library/AddTitleDialog.svelte';
	import BulkDeleteDialog from '#lib/library/BulkDeleteDialog.svelte';
	import { actOnEach } from '#lib/library/bulkRun.js';
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import { keepOrDelete, totalSize } from '#lib/library/list/usage.js';
	import { movies } from '#lib/library/movieList.js';
	import { isActivelyWanted } from '#lib/media/status.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
	let page = $state<LibraryPage<Movie>>();
	let adding = $state(false);
	let deleting = $state<Movie[] | null>(null);
	let busy = $state(false);

	const plural = (n: number) => `${n} ${n === 1 ? 'movie' : 'movies'}`;

	async function act(
		items: Movie[],
		run: (m: Movie) => Promise<unknown>,
		done: (n: number) => string
	) {
		busy = true;
		await actOnEach(items, run, done);
		busy = false;
		await page?.changed();
	}
	const watched = (items: Movie[], on: boolean) =>
		act(
			items,
			(m) => updateMovieWatchState(m.id, { watched: on }),
			(n) => `Marked ${plural(n)} ${on ? 'watched' : 'not watched'}`
		);
</script>

<LibraryPage
	bind:this={page}
	title="Movies"
	section={movies}
	{data}
	rails="movies"
	updates="movie_updated"
	add={auth.canManage ? { label: 'Add a movie', run: () => (adding = true) } : undefined}
	note={(m) => keepOrDelete(m)}
	detail={totalSize}
>
	{#snippet actions(items: Movie[])}
		<button class="btn btn-quiet" disabled={busy} onclick={() => watched(items, true)}>
			Mark watched
		</button>
		{#if auth.isAdmin}
			<button class="btn btn-danger" disabled={busy} onclick={() => (deleting = items)}>
				Delete…
			</button>
		{/if}
	{/snippet}
	{#snippet more(items: Movie[])}
		{const missing = $derived(
			items.filter((m) => !m.is_in_library && !isActivelyWanted(m.want_status))
		)}
		{const chasing = $derived(items.filter((m) => isActivelyWanted(m.want_status)))}
		<button role="menuitem" onclick={() => watched(items, false)}>Mark not watched</button>
		<button
			role="menuitem"
			onclick={() =>
				act(
					items,
					(m) => addToWatchlist('movie', m.id),
					(n) => `Added ${plural(n)} to your watchlist`
				)}
		>
			Add to watchlist
		</button>
		{#if auth.canManage}
			<button
				role="menuitem"
				disabled={!missing.length}
				onclick={() =>
					act(
						missing,
						(m) => wantMovie(m.id),
						(n) => `Looking for ${plural(n)}`
					)}
			>
				Want{missing.length ? ` ${missing.length}` : ''}
				{#if !missing.length}<span class="hint">
						Everything here is wanted or in the library
					</span>{/if}
			</button>
			<button
				role="menuitem"
				disabled={!chasing.length}
				onclick={() =>
					act(
						chasing,
						(m) => unwantMovie(m.id),
						(n) => `Stopped looking for ${plural(n)}`
					)}
			>
				Stop wanting{chasing.length ? ` ${chasing.length}` : ''}
				{#if !chasing.length}<span class="hint">None of these are wanted</span>{/if}
			</button>
		{/if}
	{/snippet}
	{#snippet empty()}
		<p>
			No movies yet.{auth.canManage
				? ' Add one, or point a media folder at your movies in Settings.'
				: ''}
		</p>
	{/snippet}
</LibraryPage>

{#if adding}<AddTitleDialog mode="movie" onClose={() => (adding = false)} />{/if}
{#if deleting}
	<BulkDeleteDialog
		kind="movie"
		noun="movie"
		titles={deleting}
		onDeleted={(ids) => void page?.removed(ids)}
		onClose={() => (deleting = null)}
	/>
{/if}
