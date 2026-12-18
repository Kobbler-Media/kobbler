<script lang="ts">
	import { goto } from '$app/navigation';
	import { onDestroy, untrack } from 'svelte';
	import { InfiniteScroll, AlphaBar, toasts } from '@koblibs/ui';
	import Plus from '@lucide/svelte/icons/plus';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import Search from '@lucide/svelte/icons/search';
	import { getMovieFirstByLetter, getMovies, type Movie } from '#lib/api/index.js';
	import MediaGrid from '#lib/library/MediaGrid.svelte';
	import SelectionBar from '#lib/library/SelectionBar.svelte';
	import BulkDeleteDialog from '#lib/library/BulkDeleteDialog.svelte';
	import AddTitleDialog from '#lib/library/AddTitleDialog.svelte';
	import {
		MOVIE_FILTERS,
		MOVIE_SORTS,
		letterJumpAvailable,
		mergePage,
		movieListParams,
		movieQueryString,
		movieTile,
		type MoviePage,
		type MovieQuery
	} from '#lib/library/movieList.js';
	import { toggleSelection } from '#lib/library/selection.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const q = $derived(data.q);

	let items = $state<Movie[]>([]);
	let next = $state<string | null>(null);
	let prev = $state<string | null>(null);
	let total = $state<number | undefined>();
	let loading = $state(false);
	// Seeded once: re-seeding on every load would eat keys typed while the last search was in flight.
	let text = $state(untrack(() => data.q.q));

	$effect(() => {
		items = data.page.items;
		next = data.page.next_cursor;
		prev = data.page.prev_cursor ?? null;
		total = data.page.total_count;
	});

	let selecting = $state(false);
	let selected = $state(new Set<string>());
	let anchor: string | null = null;
	let confirmDelete = $state(false);
	let adding = $state(false);

	const tiles = $derived(items.map((m) => movieTile(m, q.sort)));
	const picked = $derived(items.filter((m) => selected.has(m.id)));
	const pickedBytes = $derived(picked.reduce((s, m) => s + (m.size_bytes ?? 0), 0));

	function view(patch: Partial<MovieQuery>) {
		return goto(link('/movies', movieQueryString({ ...q, ...patch })), {
			replace: true,
			reset: false
		});
	}

	let typing: ReturnType<typeof setTimeout> | undefined;
	function onSearchInput() {
		clearTimeout(typing);
		typing = setTimeout(() => view({ q: text.trim() }), 300);
	}

	async function fetchPage(page: MoviePage, mode: 'append' | 'prepend' | 'replace') {
		loading = true;
		try {
			const r = await getMovies(movieListParams(q, page));
			if (mode === 'replace') {
				items = r.items;
				next = r.next_cursor;
				prev = r.prev_cursor ?? null;
				if (r.total_count != null) total = r.total_count;
			} else if (mode === 'append') {
				items = mergePage(items, r.items, 'append');
				next = r.next_cursor;
			} else {
				items = mergePage(items, r.items, 'prepend');
				prev = r.prev_cursor ?? null;
			}
		} catch (e) {
			toasts.error('Could not load movies', e);
		} finally {
			loading = false;
		}
	}

	async function jump(letter: string | null) {
		if (!letter) {
			await fetchPage({}, 'replace');
			scrollTo({ top: 0 });
			return;
		}
		try {
			const first = await getMovieFirstByLetter(letter);
			if (!first) return toasts.show(`No movies start with ${letter}`);
			await fetchPage({ around: first.id, around_before: 0 }, 'replace');
			scrollTo({ top: 0 });
		} catch (e) {
			toasts.error(`Could not jump to ${letter}`, e);
		}
	}

	// Re-request the rows already on screen so a change elsewhere shows up without losing the place.
	function reloadInPlace() {
		const limit = Math.min(Math.max(items.length, 60), 200);
		if (prev && items[0] && q.sort === 'title')
			return fetchPage({ around: items[0].id, around_before: 0, limit }, 'replace');
		return fetchPage({ limit }, 'replace');
	}

	const onMovieUpdated = onDebounced('movie_updated', () => void reloadInPlace(), 800, 5000);
	onDestroy(() => {
		off('movie_updated', onMovieUpdated);
		clearTimeout(typing);
	});

	function toggle(key: string, shift: boolean) {
		selected = toggleSelection(
			selected,
			items.map((m) => m.id),
			key,
			anchor,
			shift
		);
		anchor = key;
	}

	function endSelect() {
		selecting = false;
		selected = new Set();
		anchor = null;
	}

	const heading = $derived(
		q.filter === 'wanted' ? 'Wanted' : q.filter === 'library' ? 'In your library' : 'All movies'
	);
</script>

<svelte:head><title>Movies · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head">
		<div>
			<h1>Movies</h1>
			<p class="muted">
				{heading}{total != null ? ` · ${total} ${total === 1 ? 'movie' : 'movies'}` : ''}
			</p>
		</div>
		<div class="list-tools">
			<label class="list-search">
				<Search size={18} aria-hidden="true" />
				<input
					class="input"
					type="search"
					placeholder="Search movies"
					aria-label="Search movies"
					bind:value={text}
					oninput={onSearchInput}
				/>
			</label>
			{#if auth.isAdmin}
				<button
					class="btn btn-quiet"
					aria-pressed={selecting}
					onclick={() => (selecting ? endSelect() : (selecting = true))}
				>
					<ListChecks size={18} /> Select
				</button>
			{/if}
			{#if auth.canManage}
				<button class="btn btn-primary" onclick={() => (adding = true)}>
					<Plus size={18} /> Add a movie
				</button>
			{/if}
		</div>
	</header>

	<div class="filters">
		<div class="seg-bar" role="group" aria-label="Show">
			{#each MOVIE_FILTERS as f (f.id)}
				<button aria-pressed={q.filter === f.id} onclick={() => view({ filter: f.id })}>
					{f.label}
				</button>
			{/each}
		</div>
		<label class="sort">
			<span class="muted">Sort</span>
			<select
				class="select"
				value={q.sort}
				onchange={(e) => view({ sort: e.currentTarget.value as MovieQuery['sort'] })}
			>
				{#each MOVIE_SORTS as s (s.value)}<option value={s.value}>{s.label}</option>{/each}
			</select>
		</label>
	</div>

	{#if letterJumpAvailable(q)}
		<AlphaBar letters={data.letters} onjump={jump} />
	{/if}

	{#if selecting}
		<SelectionBar
			count={selected.size}
			bytes={pickedBytes}
			noun="movie"
			onSelectAll={() => (selected = new Set(items.map((m) => m.id)))}
			onClear={() => (selected = new Set())}
			onDelete={() => (confirmDelete = true)}
			onDone={endSelect}
		/>
	{/if}

	{#if prev}
		<div class="earlier">
			<button
				class="btn btn-quiet btn-sm"
				disabled={loading}
				onclick={() => fetchPage({ cursor: prev ?? undefined, direction: 'backward' }, 'prepend')}
			>
				Show earlier titles
			</button>
		</div>
	{/if}

	{#if items.length}
		<MediaGrid {tiles} showStatus={q.filter === 'all'} {selecting} {selected} ontoggle={toggle} />
		<InfiniteScroll
			hasMore={!!next}
			{loading}
			onLoadMore={() => fetchPage({ cursor: next ?? undefined, direction: 'forward' }, 'append')}
		/>
	{:else if q.q}
		<p class="empty">No movies match "{q.q}".</p>
	{:else if q.filter === 'wanted'}
		<p class="empty">Nothing is wanted right now.</p>
	{:else}
		<p class="empty">
			No movies yet.{auth.canManage
				? ' Add one, or point a media folder at your movies in Settings.'
				: ''}
		</p>
	{/if}
</div>

{#if confirmDelete}
	<BulkDeleteDialog
		kind="movie"
		noun="movie"
		titles={picked}
		onDeleted={() => {
			selected = new Set();
			void reloadInPlace();
		}}
		onClose={() => (confirmDelete = false)}
	/>
{/if}

{#if adding}
	<AddTitleDialog mode="movie" onClose={() => (adding = false)} />
{/if}

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 16px;
	}
	.sort {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.sort .select {
		width: auto;
	}
	.earlier {
		display: flex;
		justify-content: center;
		margin-bottom: 16px;
	}
</style>
