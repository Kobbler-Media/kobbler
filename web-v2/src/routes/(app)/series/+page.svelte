<script lang="ts">
	import { getSeries } from '#lib/api/index.js';
	import CollectionList from '#lib/books/CollectionList.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
</script>

<svelte:head><title>Series · kobbler</title></svelte:head>

<CollectionList
	kind="series"
	title="Series"
	first={data.first}
	q={data.q}
	wanting={data.wanting}
	href={(query) => link('/series', query)}
	fetchPage={(p) =>
		getSeries({
			...p,
			search: data.q || undefined,
			wanting: data.wanting || undefined,
			include_no_books: data.wanting || undefined,
			format: 'ebook',
			limit: 60
		})}
/>
