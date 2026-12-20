<script lang="ts">
	import BooksNav from '#lib/books/BooksNav.svelte';
	import CollectionAdd from '#lib/books/CollectionAdd.svelte';
	import { series } from '#lib/books/collections.js';
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
	let adding = $state(false);
</script>

<LibraryPage
	title="Series"
	section={series}
	{data}
	updates="series_updated"
	add={auth.canManage ? { label: 'Add a series', run: () => (adding = true) } : undefined}
>
	{#snippet subnav()}<BooksNav />{/snippet}
	{#snippet empty()}<p>No series yet. They arrive with your books.</p>{/snippet}
</LibraryPage>

{#if adding}<CollectionAdd kind="series" onClose={() => (adding = false)} />{/if}
