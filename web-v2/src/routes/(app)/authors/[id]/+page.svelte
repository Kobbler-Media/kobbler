<script lang="ts">
	import CollectionPage from '#lib/books/CollectionPage.svelte';
	import { seriesOf } from '#lib/books/want.js';
	import { plural } from '#lib/books/collection.js';
	import { joinMeta } from '#lib/media/format.js';
	import { route } from '#lib/shell/link.js';

	let { data } = $props();
	const a = $derived(data.author);
	const series = $derived(seriesOf(data.books));
	const owned = $derived(data.books.filter((b) => b.is_in_library !== false).length);
</script>

<svelte:head><title>{a.name} · kobbler</title></svelte:head>

<CollectionPage
	kind="author"
	entity={a}
	books={data.books}
	cover={a.image_url}
	overview={a.bio}
	facts={joinMeta(
		plural(owned, 'book') + ' in your library',
		a.known_book_count ? `${a.known_book_count} known` : null,
		series.length ? plural(series.length, 'series', 'series') : null
	)}
>
	{#snippet extra()}
		{#if series.length}
			<section class="series">
				<h2>Series</h2>
				<ul>
					{#each series as s (s.id)}
						<li>
							<a class="btn btn-quiet btn-sm" href={route('/series/[id]', { id: s.id })}>
								{s.name} <span class="muted">{s.count}</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/snippet}
</CollectionPage>

<style>
	h2 {
		font-size: var(--fs-xl);
		margin-bottom: 12px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
