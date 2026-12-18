<script lang="ts">
	import { goto } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import type { AuthorSummary, PaginatedResponse, SeriesSummary } from '#lib/api/types.js';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import { toasts } from '@koblibs/ui';
	import { route } from '#lib/shell/link.js';
	import Plus from '@lucide/svelte/icons/plus';
	import { auth } from '#lib/state/auth.svelte.js';
	import { plural, type Kind } from './collection.js';
	import CollectionAdd from './CollectionAdd.svelte';

	type Item = AuthorSummary | SeriesSummary;

	let {
		kind,
		title,
		first,
		q,
		wanting,
		fetchPage,
		href
	}: {
		kind: Kind;
		title: string;
		first: PaginatedResponse<Item>;
		q: string;
		wanting: boolean;
		fetchPage: (p: { cursor?: string; search_offset?: number }) => Promise<PaginatedResponse<Item>>;
		href: (query: Record<string, string | undefined>) => string;
	} = $props();

	let items = $state<Item[]>([]);
	let cursor = $state<string | null>(null);
	let offset = $state(0);
	let total = $state(0);
	let loading = $state(false);
	let failed = $state(false);
	let search = $state('');
	let sentinel = $state<HTMLElement>();
	let adding = $state(false);

	$effect(() => {
		items = first.items;
		cursor = first.next_cursor;
		offset = first.items.length;
		total = first.total_count ?? first.items.length;
		failed = false;
		search = q;
	});

	const hasMore = $derived(q ? offset < total : !!cursor);

	async function more() {
		if (loading || !hasMore) return;
		loading = true;
		failed = false;
		try {
			const p = await fetchPage(q ? { search_offset: offset } : { cursor: cursor ?? undefined });
			const seen = new Set(items.map((i) => i.id));
			items = [...items, ...p.items.filter((i) => !seen.has(i.id))];
			cursor = p.next_cursor;
			offset += p.items.length;
			if (q && p.items.length === 0) total = offset;
		} catch (e) {
			failed = true;
			toasts.error(`Could not load more ${kind === 'author' ? 'authors' : 'series'}`, e);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (!sentinel) return;
		const io = new IntersectionObserver(
			(es) => es.some((e) => e.isIntersecting) && !failed && void more(),
			{ rootMargin: '800px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	function onSearch() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			if (search.trim() !== q)
				void goto(href({ q: search.trim() || undefined, wanting: wanting ? '1' : undefined }), {
					reset: false,
					replace: true
				});
		}, 350);
	}

	const tile = (i: Item) => {
		const author = kind === 'author' ? (i as AuthorSummary) : null;
		return {
			key: i.id,
			href:
				kind === 'author'
					? route('/authors/[id]', { id: i.id })
					: route('/series/[id]', { id: i.id }),
			title: i.name,
			meta: plural(i.book_count, 'book') + (i.wanted_count ? ` · ${i.wanted_count} wanted` : ''),
			poster: author
				? (author.image_url ?? null)
				: ((i as SeriesSummary).image_url ?? i.cover_urls[0] ?? null)
		};
	};
</script>

<div class="page">
	<header class="page-head">
		<div>
			<h1>{title}</h1>
			<p class="muted">
				{total.toLocaleString()}
				{kind === 'author' ? (total === 1 ? 'author' : 'authors') : 'series'}
			</p>
		</div>
		<div class="list-tools">
			<label class="list-search">
				<Search size={18} />
				<input
					class="input"
					type="search"
					placeholder="Search {title.toLowerCase()}"
					aria-label="Search {title.toLowerCase()}"
					bind:value={search}
					oninput={onSearch}
				/>
			</label>
			<a
				class="btn btn-quiet"
				aria-current={wanting ? 'true' : undefined}
				href={href({ q: q || undefined, wanting: wanting ? undefined : '1' })}
			>
				{wanting ? 'Showing wanting' : 'Wanting only'}
			</a>
			{#if auth.canManage}
				<button class="btn btn-primary" onclick={() => (adding = true)}>
					<Plus size={18} />
					{kind === 'author' ? 'Add an author' : 'Add a series'}
				</button>
			{/if}
		</div>
	</header>

	{#if items.length === 0}
		<p class="empty">
			{q
				? `Nothing matches "${q}".`
				: wanting
					? 'Nothing is set to want books yet.'
					: 'Nothing here yet.'}
		</p>
	{:else}
		<ul class="grid" class:round={kind === 'author'}>
			{#each items as i (i.id)}
				<li><PosterCard tile={tile(i)} /></li>
			{/each}
		</ul>
	{/if}
	{#if hasMore}
		<div class="more" bind:this={sentinel}>
			<button class="btn btn-quiet" disabled={loading} onclick={more}>
				{loading ? 'Loading…' : failed ? 'Try again' : 'Load more'}
			</button>
		</div>
	{/if}
</div>

{#if adding}<CollectionAdd {kind} onClose={() => (adding = false)} />{/if}

<style>
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(128px, 8.5vw + 40px, 210px), 1fr));
		gap: clamp(12px, 1.4vw, 22px);
		--card-w: 100%;
	}
	@media (max-width: 500px) {
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
			gap: 10px;
		}
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 32px 0;
	}
</style>
