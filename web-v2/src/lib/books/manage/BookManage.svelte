<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import { ManageCard, StatusPill, toasts } from '@koblibs/ui';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import FilesCard from './FilesCard.svelte';
	import CoverCard from './CoverCard.svelte';
	import DevicesCard from './DevicesCard.svelte';
	import KindleCard from './KindleCard.svelte';

	let {
		book,
		canSearchReleases,
		onReleases,
		onEdit,
		onMatch
	}: {
		book: Book;
		canSearchReleases: boolean;
		onReleases: () => void;
		onEdit: () => void;
		onMatch: () => void;
	} = $props();

	const inLibrary = $derived(book.is_in_library !== false);
	const pill = $derived(statusPill(inLibrary, book.want_status));
	const wanted = $derived(isActivelyWanted(book.want_status));
	let busy = $state(false);

	async function act(fn: () => Promise<unknown>, done: string) {
		busy = true;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = false;
		}
	}

	const ids = $derived(Object.entries(book.identifiers ?? {}));
</script>

<div class="grid">
	<ManageCard title="Acquisition">
		<div class="row">
			{#if pill}<StatusPill {...pill} />{:else}<span class="muted">Not wanted</span>{/if}
		</div>
		<div class="btns">
			{#if !inLibrary}
				{#if wanted}
					<button
						class="btn btn-quiet btn-sm"
						disabled={busy}
						onclick={() => act(() => api.skipBook(book.id), 'Removed from Wanted')}
					>
						Stop wanting
					</button>
				{:else}
					<button
						class="btn btn-quiet btn-sm"
						disabled={busy}
						onclick={() => act(() => api.wantBook(book.id), 'Added to Wanted')}
					>
						Add to Wanted
					</button>
				{/if}
			{/if}
			{#if canSearchReleases}
				<button class="btn btn-quiet btn-sm" onclick={onReleases}>Search releases</button>
			{/if}
		</div>
	</ManageCard>

	<ManageCard title="Details">
		<p class="muted small">
			Fix the title, authors or series by hand, or match the book against the metadata providers.
		</p>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={onEdit}>Edit details</button>
			<button class="btn btn-quiet btn-sm" onclick={onMatch}>Fix match</button>
		</div>
		{#if ids.length}
			<dl>
				{#each ids as [k, v] (k)}<dt>{k}</dt>
					<dd>{v}</dd>{/each}
			</dl>
		{/if}
	</ManageCard>

	<CoverCard {book} />
	{#if inLibrary}
		<FilesCard {book} />
		<DevicesCard {book} />
		<KindleCard bookId={book.id} />
	{/if}
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 16px;
		align-items: start;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 12px;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-sm);
		margin-bottom: 12px;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 4px 16px;
		margin: 16px 0 0;
		font-size: var(--fs-sm);
	}
	dt {
		color: var(--text-lo);
		text-transform: capitalize;
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
