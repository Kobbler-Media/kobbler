<script lang="ts">
	import { getAuthors } from '#lib/api/index.js';
	import CollectionList from '#lib/books/CollectionList.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
</script>

<svelte:head><title>Authors · kobbler</title></svelte:head>

<CollectionList
	kind="author"
	title="Authors"
	first={data.first}
	q={data.q}
	wanting={data.wanting}
	href={(query) => link('/authors', query)}
	fetchPage={(p) =>
		getAuthors({
			...p,
			search: data.q || undefined,
			wanting: data.wanting || undefined,
			include_no_books: data.wanting || undefined,
			format: 'ebook',
			limit: 60
		})}
/>
