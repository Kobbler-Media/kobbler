<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import BookGrid from '#lib/books/BookGrid.svelte';
	import BulkDelete from '#lib/books/BulkDelete.svelte';
	import ShelfPicker from '#lib/books/ShelfPicker.svelte';
	import DevicePicker from '#lib/books/DevicePicker.svelte';
	import { AlphaBar, toasts } from '@koblibs/ui';
	import AddTitleDialog from '#lib/library/AddTitleDialog.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import {
		apiParams,
		FORMATS,
		letterLookup,
		PAGE_SIZE,
		SORTS,
		STATUSES,
		toUrlQuery,
		type BookQuery
	} from '#lib/books/query.js';
	import { toggleSelection } from '#lib/books/selection.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { formatBytes } from '#lib/media/format.js';

	let { data } = $props();
	const q = $derived(data.query);

	let items = $state<Book[]>([]);
	let cursor = $state<string | null>(null);
	let offset = $state(0);
	let total = $state(0);
	let loadingMore = $state(false);
	let moreFailed = $state(false);
	let search = $state('');
	let selecting = $state(false);
	let selected = $state(new Set<string>());
	let anchor: string | null = null;
	let dialog = $state<'' | 'delete' | 'shelf' | 'devices' | 'add'>('');
	let sentinel = $state<HTMLElement>();

	$effect(() => {
		items = data.list.items;
		cursor = data.list.next_cursor;
		offset = data.list.items.length;
		total = data.list.total_count ?? data.list.items.length;
		moreFailed = false;
		search = data.query.q;
	});

	// A search pages by offset; it has more while the total says so.
	const hasMore = $derived(!q.shelf && (q.q ? offset < total : !!cursor));
	const shelf = $derived(data.shelves.find((s) => s.id === q.shelf));
	const statuses = $derived(STATUSES.filter((s) => !('manage' in s) || auth.canManage));
	const chosen = $derived(items.filter((b) => selected.has(b.id)));

	function update(patch: Partial<BookQuery>) {
		void goto(link('/books', toUrlQuery({ ...q, ...patch })), {
			reset: false,
			replace: patch.q !== undefined
		});
	}

	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	function onSearch() {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => {
			if (search.trim() !== q.q) update({ q: search.trim() });
		}, 350);
	}

	async function loadMore() {
		if (loadingMore || !hasMore) return;
		loadingMore = true;
		moreFailed = false;
		try {
			const page = await api.getBooks(
				apiParams(q, { cursor: cursor ?? undefined, offset }, PAGE_SIZE)
			);
			const seen = new Set(items.map((b) => b.id));
			items = [...items, ...page.items.filter((b) => !seen.has(b.id))];
			cursor = page.next_cursor;
			offset += page.items.length;
			if (page.total_count != null) total = page.total_count;
			if (q.q && page.items.length === 0) total = offset;
		} catch (e) {
			moreFailed = true;
			toasts.error('Could not load more books', e);
		} finally {
			loadingMore = false;
		}
	}

	$effect(() => {
		if (!sentinel) return;
		const io = new IntersectionObserver(
			(es) => es.some((e) => e.isIntersecting) && !moreFailed && void loadMore(),
			{ rootMargin: '800px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});

	const lookup = $derived(letterLookup(q));

	async function jump(letter: string | null) {
		try {
			let around: string | undefined;
			if (letter && lookup) {
				const first = await api.getFirstBookByLetter(
					letter,
					lookup.filter,
					lookup.inLibrary,
					lookup.format
				);
				if (!first) return toasts.show(`No books start with ${letter}`);
				around = first.id;
			}
			const page = await api.getBooks(apiParams(q, { around }, PAGE_SIZE));
			items = page.items;
			cursor = page.next_cursor;
			moreFailed = false;
			scrollTo({ top: 0 });
		} catch (e) {
			toasts.error(letter ? `Could not jump to ${letter}` : 'Could not go back to the start', e);
		}
	}

	function toggle(id: string, e: MouseEvent) {
		const r = toggleSelection(
			selected,
			items.map((b) => b.id),
			id,
			anchor,
			e.shiftKey
		);
		selected = r.selected;
		anchor = r.anchor;
	}

	function endSelect() {
		selecting = false;
		selected = new Set();
		anchor = null;
	}
</script>

<svelte:head><title>Books · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head">
		<div>
			<h1>Books</h1>
			<p class="muted">
				{total.toLocaleString()}
				{total === 1 ? 'book' : 'books'}{shelf ? ` on ${shelf.name}` : ''}
			</p>
		</div>
		<div class="list-tools">
			<label class="list-search">
				<Search size={18} />
				<input
					class="input"
					type="search"
					placeholder="Search books"
					aria-label="Search books"
					bind:value={search}
					oninput={onSearch}
				/>
			</label>
			{#if auth.canManage}
				<button
					class="btn btn-quiet"
					aria-pressed={selecting}
					onclick={() => (selecting ? endSelect() : (selecting = true))}
				>
					{selecting ? 'Done' : 'Select'}
				</button>
				<button class="btn btn-primary" onclick={() => (dialog = 'add')}>
					<Plus size={18} /> Add a book
				</button>
			{/if}
		</div>
	</header>

	<div class="filters" role="group" aria-label="Filters">
		{#if !q.shelf}
			<label>
				<span class="sr-only">Status</span>
				<select
					class="select"
					value={q.status}
					onchange={(e) => update({ status: e.currentTarget.value as BookQuery['status'] })}
				>
					{#each statuses as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
				</select>
			</label>
			<label>
				<span class="sr-only">Format</span>
				<select
					class="select"
					value={q.format}
					onchange={(e) => update({ format: e.currentTarget.value as BookQuery['format'] })}
				>
					{#each FORMATS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
				</select>
			</label>
			<label>
				<span class="sr-only">Sort</span>
				<select
					class="select"
					value={q.sort}
					disabled={!!q.q}
					title={q.q ? 'A search is ordered by relevance' : undefined}
					onchange={(e) => update({ sort: e.currentTarget.value as BookQuery['sort'] })}
				>
					{#each SORTS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
				</select>
			</label>
		{/if}
		{#if data.shelves.length}
			<label>
				<span class="sr-only">Shelf</span>
				<select
					class="select"
					value={q.shelf}
					onchange={(e) => update({ shelf: e.currentTarget.value, q: '' })}
				>
					<option value="">Any shelf</option>
					{#each data.shelves as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
				</select>
			</label>
		{/if}
		{#if shelf}
			<a class="btn btn-quiet btn-sm" href={route('/shelves/[id]', { id: shelf.id })}>Open shelf</a>
		{/if}
	</div>

	{#if lookup}<AlphaBar letters={data.letters} onjump={jump} />{/if}

	{#if items.length === 0}
		<p class="empty">
			{#if q.q}No books match "{q.q}".{:else if shelf}{shelf.name} is empty.{:else}No books here
				yet.{/if}
		</p>
	{:else}
		<BookGrid
			books={items}
			{selecting}
			{selected}
			onToggle={toggle}
			showStatus={q.status === 'all'}
		/>
	{/if}

	{#if hasMore}
		<div class="more" bind:this={sentinel}>
			<button class="btn btn-quiet" disabled={loadingMore} onclick={loadMore}>
				{loadingMore ? 'Loading…' : moreFailed ? 'Try again' : 'Load more'}
			</button>
		</div>
	{/if}
</div>

{#if selecting}
	<div class="selbar" role="region" aria-label="Selection">
		<span class="count">
			{selected.size} selected{chosen.length
				? ` · ${formatBytes(chosen.reduce((n, b) => n + (b.size_bytes ?? 0), 0))}`
				: ''}
		</span>
		<button
			class="btn btn-quiet btn-sm"
			onclick={() => (selected = new Set(items.map((b) => b.id)))}
		>
			Select all {items.length}
		</button>
		<button
			class="btn btn-quiet btn-sm"
			disabled={!selected.size}
			onclick={() => (selected = new Set())}
		>
			Clear
		</button>
		<span class="gap"></span>
		<button
			class="btn btn-quiet btn-sm"
			disabled={!selected.size}
			onclick={() => (dialog = 'shelf')}
		>
			Add to shelf
		</button>
		<button
			class="btn btn-quiet btn-sm"
			disabled={!selected.size}
			onclick={() => (dialog = 'devices')}
		>
			Send to devices
		</button>
		{#if auth.isAdmin}<button
				class="btn btn-danger btn-sm"
				disabled={!selected.size}
				onclick={() => (dialog = 'delete')}
			>
				Delete
			</button>{/if}
	</div>
{/if}

{#if dialog === 'add'}
	<AddTitleDialog mode="book" onClose={() => (dialog = '')} />
{:else if dialog === 'shelf'}
	<ShelfPicker
		bookIds={[...selected]}
		onClose={() => (dialog = '')}
		onDone={() => void invalidateAll()}
	/>
{:else if dialog === 'devices'}
	<DevicePicker bookIds={[...selected]} onClose={() => (dialog = '')} />
{:else if dialog === 'delete'}
	<BulkDelete
		books={chosen}
		onDeleted={() => {
			selected = new Set();
			void invalidateAll();
		}}
		onClose={() => (dialog = '')}
	/>
{/if}

<style>
	.page {
		padding-bottom: 120px;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: -8px 0 24px;
	}
	.filters .select {
		width: auto;
		border-radius: var(--pill);
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 32px 0;
	}
	.selbar {
		position: fixed;
		left: 50%;
		bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		transform: translateX(-50%);
		z-index: var(--z-menu);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		width: max-content;
		max-width: calc(100vw - 24px);
		padding: 10px 12px 10px 18px;
		border-radius: var(--r4);
		background: var(--elev2);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
	}
	.count {
		font-weight: 650;
	}
	.gap {
		flex: 1;
		min-width: 8px;
	}
	@media (max-width: 700px) {
		.selbar {
			bottom: calc(76px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
