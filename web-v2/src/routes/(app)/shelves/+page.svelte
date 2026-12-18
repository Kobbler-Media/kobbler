<script lang="ts">
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import ShelfCard from '#lib/books/ShelfCard.svelte';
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
			const { id } = await api.createShelf(n);
			toasts.show(`Created ${n}`);
			await goto(route('/shelves/[id]', { id }));
		} catch (err) {
			toasts.error('Could not create the shelf', err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Shelves · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head">
		<div>
			<h1>Shelves</h1>
			<p class="muted">Your own lists of books.</p>
		</div>
		<button class="btn btn-primary" onclick={() => (creating = true)}>
			<Plus size={18} /> New shelf
		</button>
	</header>
	{#if data.shelves.length === 0}
		<div class="empty">
			<p>
				No shelves yet. Make one, then add books from a book's page or by selecting several on
				Books.
			</p>
		</div>
	{:else}
		<ul class="grid">
			{#each data.shelves as s (s.id)}
				<li><ShelfCard shelf={s} /></li>
			{/each}
		</ul>
	{/if}
</div>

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

<style>
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(220px, 18vw, 320px), 1fr));
		gap: clamp(12px, 1.4vw, 22px);
	}
</style>
