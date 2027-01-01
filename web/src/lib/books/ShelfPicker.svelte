<script lang="ts">
	import { onMount } from 'svelte';
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { ShelfSummary } from '#lib/api/types.js';

	let {
		bookIds = [],
		put = (shelfId) => api.addToShelf(shelfId, bookIds),
		onClose,
		onDone
	}: {
		bookIds?: string[];
		/** For a book that has no id until it is put somewhere. */
		put?: (shelfId: string) => Promise<unknown>;
		onClose: () => void;
		onDone?: () => void;
	} = $props();

	let shelves = $state<ShelfSummary[] | null>(null);
	let loadError = $state('');
	let name = $state('');
	let busy = $state(false);

	onMount(async () => {
		try {
			shelves = (await api.getShelves(undefined, 200)).items;
		} catch (e) {
			loadError = errorText(e, 'Could not load your shelves.');
		}
	});

	const what = $derived(bookIds.length > 1 ? `${bookIds.length} books` : 'the book');

	async function add(shelfId: string, shelfName: string) {
		busy = true;
		try {
			await put(shelfId);
			toasts.show(`Added ${what} to ${shelfName}`);
			onDone?.();
			onClose();
		} catch (e) {
			toasts.error(`Could not add to ${shelfName}`, e);
		} finally {
			busy = false;
		}
	}

	async function create(e: SubmitEvent) {
		e.preventDefault();
		const n = name.trim();
		if (!n) return;
		busy = true;
		try {
			const { id } = await api.createShelf(n);
			await add(id, n);
		} catch (err) {
			toasts.error('Could not create the shelf', err);
			busy = false;
		}
	}
</script>

<Modal title="Add {what} to a shelf" {onClose} width="460px">
	{#if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if shelves === null}
		<p class="muted">Loading shelves…</p>
	{:else if shelves.length}
		<ul>
			{#each shelves as s (s.id)}
				<li>
					<button disabled={busy} onclick={() => add(s.id, s.name)}>
						<span>{s.name}</span>
						<span class="muted">{s.book_count} {s.book_count === 1 ? 'book' : 'books'}</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">You have no shelves yet.</p>
	{/if}
	<form onsubmit={create}>
		<input
			class="input"
			bind:value={name}
			placeholder="New shelf name"
			aria-label="New shelf name"
			maxlength="120"
		/>
		<button class="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
			Create and add
		</button>
	</form>
</Modal>

<style>
	ul {
		list-style: none;
		margin: 0 0 16px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-height: 50vh;
		overflow-y: auto;
	}
	li button {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--r2);
		background: var(--elev2);
		text-align: left;
	}
	li button:hover:not(:disabled) {
		background: var(--elev3);
	}
	form {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}
	.err {
		color: var(--err);
	}
	p {
		margin-bottom: 12px;
	}
</style>
