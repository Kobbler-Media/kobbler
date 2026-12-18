<script lang="ts">
	import CollectionPage from '#lib/books/CollectionPage.svelte';
	import { bookCover, bySeriesIndex } from '#lib/books/tiles.js';
	import { plural } from '#lib/books/collection.js';
	import { joinMeta } from '#lib/media/format.js';
	import { route } from '#lib/shell/link.js';

	let { data } = $props();
	const s = $derived(data.series);
	const books = $derived([...data.books].sort(bySeriesIndex));
	const owned = $derived(books.filter((b) => b.is_in_library !== false).length);
	const cover = $derived(s.image_url ?? books.map(bookCover).find(Boolean) ?? null);
	const total = $derived(s.total_book_count ?? null);
</script>

<svelte:head><title>{s.name} · kobbler</title></svelte:head>

<CollectionPage
	kind="series"
	entity={s}
	{books}
	{cover}
	meta="series"
	overview={s.description}
	facts={joinMeta(
		total
			? `${owned} of ${total} books in your library`
			: `${plural(owned, 'book')} in your library`,
		s.wanted_count ? `${s.wanted_count} wanted` : null
	)}
>
	{#snippet byline()}
		{#if s.authors.length}
			by {#each s.authors as a, i (a.id ?? a.name)}{#if i},
				{/if}{#if a.id}<a href={route('/authors/[id]', { id: a.id })}>
						{a.name}
					</a>{:else}{a.name}{/if}{/each}
		{/if}
	{/snippet}
</CollectionPage>
