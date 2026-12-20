<script lang="ts">
	import BooksNav from '#lib/books/BooksNav.svelte';
	import CollectionAdd from '#lib/books/CollectionAdd.svelte';
	import { authors } from '#lib/books/collections.js';
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
	let adding = $state(false);
</script>

<LibraryPage
	title="Authors"
	section={authors}
	{data}
	updates="author_updated"
	add={auth.canManage ? { label: 'Add an author', run: () => (adding = true) } : undefined}
>
	{#snippet subnav()}<BooksNav />{/snippet}
	{#snippet empty()}<p>No authors yet. They arrive with your books.</p>{/snippet}
</LibraryPage>

{#if adding}<CollectionAdd kind="author" onClose={() => (adding = false)} />{/if}
