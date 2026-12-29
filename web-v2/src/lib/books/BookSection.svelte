<script lang="ts">
	import type { Book } from '#lib/api/types.js';
	import { shownOf } from './authorBooks.js';
	import BookGrid from './BookGrid.svelte';

	let {
		id,
		title,
		href,
		owned,
		books,
		meta
	}: {
		id?: string;
		title: string;
		href?: string;
		owned: number;
		books: Book[];
		meta?: 'author' | 'series';
	} = $props();

	let open = $state(false);
	const shown = $derived(shownOf(books, open));
</script>

<section {id}>
	<h2>
		{#if href}<a {href}>{title}</a>{:else}{title}{/if}
		<span class="muted">{owned} of {books.length} in your library</span>
	</h2>
	<BookGrid books={shown} {meta} wanting />
	{#if shown.length < books.length}
		<button class="btn btn-quiet btn-sm all" onclick={() => (open = true)}>
			Show all {books.length}
		</button>
	{/if}
</section>

<style>
	section {
		scroll-margin-top: calc(var(--topbar-h) + 16px);
	}
	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 12px;
		font-size: var(--fs-xl);
		margin-bottom: 16px;
	}
	h2 .muted {
		font-size: var(--fs-md);
		font-weight: 500;
	}
	h2 a:hover {
		color: var(--action);
	}
	.all {
		margin-top: 16px;
	}
</style>
