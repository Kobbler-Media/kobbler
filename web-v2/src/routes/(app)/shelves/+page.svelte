<script lang="ts">
	import { goto } from '$app/navigation';
	import { Modal, toasts } from '@koblibs/ui';
	import { createShelf } from '#lib/api/index.js';
	import type { ShelfSummary } from '#lib/api/types.js';
	import BooksNav from '#lib/books/BooksNav.svelte';
	import { shelves } from '#lib/books/collections.js';
	import ShelfCard from '#lib/books/ShelfCard.svelte';
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import { route } from '#lib/shell/link.js';

	let { data } = $props();
	let creating = $state(false);
	let name = $state('');
	let busy = $state(false);

	async function create(e: SubmitEvent) {
		e.preventDefault();
		const n = name.trim();
		if (!n) return;
		busy = true;
		try {
			const { id } = await createShelf(n);
			toasts.show(`Created ${n}`);
			await goto(route('/shelves/[id]', { id }));
		} catch (err) {
			toasts.error('Could not create the shelf', err);
		} finally {
			busy = false;
		}
	}
</script>

<LibraryPage
	title="Shelves"
	section={shelves}
	{data}
	add={{ label: 'New shelf', run: () => (creating = true) }}
>
	{#snippet subnav()}<BooksNav />{/snippet}
	{#snippet card(shelf: ShelfSummary)}<ShelfCard {shelf} />{/snippet}
	{#snippet empty()}
		<p>
			No shelves yet. Make one, then add books from a book's page or by selecting several on Books.
		</p>
	{/snippet}
</LibraryPage>

{#if creating}
	<Modal title="New shelf" onClose={() => (creating = false)} width="420px">
		<form id="new-shelf" onsubmit={create}>
			<input
				class="input"
				bind:value={name}
				placeholder="Shelf name"
				aria-label="Shelf name"
				maxlength="120"
			/>
		</form>
		{#snippet footer()}
			<button class="btn btn-quiet" onclick={() => (creating = false)}>Cancel</button>
			<button
				class="btn btn-primary"
				type="submit"
				form="new-shelf"
				disabled={busy || !name.trim()}
			>
				Create
			</button>
		{/snippet}
	</Modal>
{/if}
