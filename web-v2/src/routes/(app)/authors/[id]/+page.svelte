<script lang="ts">
	import CollectionPage from '#lib/books/CollectionPage.svelte';
	import AuthorBooks from '#lib/books/AuthorBooks.svelte';
	import { byAuthor } from '#lib/books/authorBooks.js';
	import { inLibrary } from '#lib/books/want.js';
	import { plural } from '#lib/books/collection.js';
	import { joinMeta } from '#lib/media/format.js';

	let { data } = $props();
	const a = $derived(data.author);
	const nSeries = $derived(byAuthor(data.books).series.length);
	const owned = $derived(data.books.filter(inLibrary).length);
</script>

<svelte:head><title>{a.name} · kobbler</title></svelte:head>

{#snippet grouped()}<AuthorBooks books={data.books} />{/snippet}

<CollectionPage
	kind="author"
	entity={a}
	books={data.books}
	cover={a.image_url}
	overview={a.bio}
	facts={joinMeta(
		plural(owned, 'book') + ' in your library',
		a.known_book_count ? `${a.known_book_count} known` : null,
		nSeries ? plural(nSeries, 'series', 'series') : null
	)}
	list={nSeries ? grouped : undefined}
/>
