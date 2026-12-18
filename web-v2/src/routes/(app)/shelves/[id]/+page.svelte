<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Plus from '@lucide/svelte/icons/plus';
	import { Modal, Menu, Confirm, toasts, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import BookGrid from '#lib/books/BookGrid.svelte';
	import { toggleSelection } from '#lib/books/selection.js';
	import { authorNames } from '#lib/books/tiles.js';
	import { plural } from '#lib/books/collection.js';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const shelf = $derived(data.shelf);

	let menuOpen = $state(false);
	let dialog = $state<'' | 'rename' | 'delete' | 'add'>('');
	let selecting = $state(false);
	let selected = $state(new Set<string>());
	let anchor: string | null = null;
	let name = $state('');
	let busy = $state(false);
	let query = $state('');
	let found = $state<Book[] | null>(null);
	let findError = $state('');

	const onShelf = $derived(new Set(data.books.map((b) => b.id)));

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await api.renameShelf(shelf.id, name.trim());
			toasts.show('Shelf renamed');
			dialog = '';
			await invalidateAll();
		} catch (err) {
			toasts.error('Could not rename the shelf', err);
		} finally {
			busy = false;
		}
	}

	async function remove() {
		busy = true;
		try {
			await api.removeFromShelf(shelf.id, [...selected]);
			toasts.show(`Removed ${plural(selected.size, 'book')} from ${shelf.name}`);
			selected = new Set();
			selecting = false;
			await invalidateAll();
		} catch (err) {
			toasts.error('Could not remove the books', err);
		} finally {
			busy = false;
		}
	}

	async function find(e: SubmitEvent) {
		e.preventDefault();
		findError = '';
		try {
			found = (await api.getBooks({ search: query.trim(), limit: 30 })).items;
		} catch (err) {
			findError = errorText(err, 'Search failed');
		}
	}

	async function add(b: Book) {
		try {
			await api.addToShelf(shelf.id, [b.id]);
			toasts.show(`Added ${b.title}`);
			await invalidateAll();
		} catch (err) {
			toasts.error(`Could not add ${b.title}`, err);
		}
	}
</script>

<svelte:head><title>{shelf.name} · kobbler</title></svelte:head>

<div class="page">
	<a class="back muted" href={link('/shelves')}>Shelves</a>
	<header class="page-head">
		<div>
			<h1>{shelf.name}</h1>
			<p class="muted">{plural(data.books.length, 'book')}</p>
		</div>
		<div class="tools">
			<button class="btn btn-primary" onclick={() => (dialog = 'add')}>
				<Plus size={18} /> Add books
			</button>
			{#if data.books.length}
				<button
					class="btn btn-quiet"
					aria-pressed={selecting}
					onclick={() => ((selecting = !selecting), (selected = new Set()))}
				>
					{selecting ? 'Done' : 'Select'}
				</button>
			{/if}
			<div class="more">
				<button
					class="icon-btn ringed"
					aria-label="More actions"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={() => (menuOpen = !menuOpen)}
				>
					<Ellipsis size={20} />
				</button>
				<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="Shelf actions">
					<button role="menuitem" onclick={() => ((name = shelf.name), (dialog = 'rename'))}>
						Rename…
					</button>
					<hr />
					<button role="menuitem" class="danger" onclick={() => (dialog = 'delete')}>
						Delete shelf…
					</button>
				</Menu>
			</div>
		</div>
	</header>

	{#if data.books.length === 0}
		<p class="empty">
			This shelf is empty. Add books here, from a book's page, or by selecting several on Books.
		</p>
	{:else}
		<BookGrid
			books={data.books}
			{selecting}
			{selected}
			onToggle={(id, e) => {
				const r = toggleSelection(
					selected,
					data.books.map((b) => b.id),
					id,
					anchor,
					e.shiftKey
				);
				selected = r.selected;
				anchor = r.anchor;
			}}
		/>
	{/if}
</div>

{#if selecting}
	<div class="selbar" role="region" aria-label="Selection">
		<span class="count">{selected.size} selected</span>
		<button
			class="btn btn-quiet btn-sm"
			onclick={() => (selected = new Set(data.books.map((b) => b.id)))}
		>
			Select all
		</button>
		<button class="btn btn-danger btn-sm" disabled={!selected.size || busy} onclick={remove}>
			Remove from shelf
		</button>
	</div>
{/if}

{#if dialog === 'rename'}
	<Modal title="Rename shelf" onClose={() => (dialog = '')} width="420px">
		<form id="rename-shelf" onsubmit={rename}>
			<input class="input" bind:value={name} aria-label="Shelf name" maxlength="120" />
		</form>
		{#snippet footer()}
			<button class="btn btn-quiet" onclick={() => (dialog = '')}>Cancel</button>
			<button
				class="btn btn-primary"
				type="submit"
				form="rename-shelf"
				disabled={busy || !name.trim() || name.trim() === shelf.name}
			>
				Rename
			</button>
		{/snippet}
	</Modal>
{:else if dialog === 'delete'}
	<Confirm
		title="Delete {shelf.name}?"
		message="The shelf goes. Its books stay in the library."
		confirmLabel="Delete shelf"
		onCancel={() => (dialog = '')}
		onConfirm={async () => {
			await api.deleteShelf(shelf.id);
			toasts.show(`Deleted ${shelf.name}`);
			await goto(link('/shelves'));
		}}
	/>
{:else if dialog === 'add'}
	<Modal title="Add books to {shelf.name}" onClose={() => (dialog = '')} width="560px">
		<form class="find" onsubmit={find}>
			<input
				class="input"
				bind:value={query}
				placeholder="Search by title or author"
				aria-label="Find books"
			/>
			<button class="btn btn-primary" type="submit" disabled={!query.trim()}>Search</button>
		</form>
		{#if findError}<p class="err" role="alert">{findError}</p>{/if}
		{#if found}
			{#if found.length === 0}<p class="muted">No books match.</p>{/if}
			<ul class="found">
				{#each found as b (b.id)}
					<li>
						<div><strong>{b.title}</strong><span class="muted">{authorNames(b)}</span></div>
						{#if onShelf.has(b.id)}
							<span class="muted">On the shelf</span>
						{:else}
							<button class="btn btn-quiet btn-sm" onclick={() => add(b)}>Add</button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</Modal>
{/if}

<style>
	.page {
		padding-bottom: 120px;
	}
	.back {
		display: inline-block;
		margin-bottom: 8px;
		font-weight: 600;
	}
	.tools {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.more {
		position: relative;
	}
	.selbar {
		position: fixed;
		left: 50%;
		bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		transform: translateX(-50%);
		z-index: var(--z-menu);
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 12px 10px 18px;
		border-radius: var(--r4);
		background: var(--elev2);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
	}
	.count {
		font-weight: 650;
	}
	.find {
		display: flex;
		gap: 8px;
		margin-bottom: 12px;
	}
	.found {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: 50vh;
		overflow-y: auto;
	}
	.found li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.found li div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.err {
		color: var(--err);
	}
	@media (max-width: 700px) {
		.selbar {
			bottom: calc(76px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
