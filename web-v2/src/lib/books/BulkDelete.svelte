<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { Book, BulkDeleteResult } from '#lib/api/types.js';
	import { formatBytes } from '#lib/media/format.js';
	import { deleteInChunks } from './bulk.js';

	let { books, onDeleted, onClose }: { books: Book[]; onDeleted: () => void; onClose: () => void } =
		$props();

	// The grid behind reloads as books go, so the confirmed list is fixed here.
	const confirmed = untrack(() => books);
	const size = confirmed.reduce((n, b) => n + (b.size_bytes ?? 0), 0);
	const plural = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`;

	let deleteFiles = $state(false);
	let busy = $state(false);
	let done = $state(0);
	let failed = $state<BulkDeleteResult['failed']>([]);

	async function run() {
		busy = true;
		const r = await deleteInChunks(
			confirmed.map((b) => b.id),
			(ids) => api.bulkDeleteTitles('book', ids, deleteFiles),
			(n) => (done = n)
		);
		busy = false;
		const freed = r.bytes_freed > 0 ? `, freed ${formatBytes(r.bytes_freed)}` : '';
		if (r.error) toasts.error(`Deleted ${plural(r.deleted)}${freed}, then stopped: ${r.error}`);
		else toasts.show(`Deleted ${plural(r.deleted)}${freed}`);
		onDeleted();
		failed = r.failed;
		if (failed.length === 0) onClose();
	}
</script>

<Modal
	title={failed.length ? 'Some books were not deleted' : `Delete ${plural(confirmed.length)}?`}
	onClose={() => !busy && onClose()}
	width="520px"
>
	<ul>
		{#each failed.length ? failed.map( (f) => ({ id: f.id, title: f.title, note: f.reason }) ) : confirmed.map( (b) => ({ id: b.id, title: b.title, note: formatBytes(b.size_bytes) }) ) as row (row.id)}
			<li><span>{row.title}</span><span class="muted">{row.note}</span></li>
		{/each}
	</ul>
	{#if !failed.length}
		<label>
			<input type="checkbox" bind:checked={deleteFiles} disabled={busy} />
			Also delete the files from disk{size > 0 ? ` (${formatBytes(size)})` : ''}
		</label>
		<p class="muted note">
			{deleteFiles
				? "Everything in each book's own folder goes too. This can't be undone."
				: 'The files stay on disk and later scans skip them. No space is freed.'}
		</p>
	{/if}
	{#snippet footer()}
		{#if failed.length}
			<button class="btn btn-quiet" onclick={onClose}>Close</button>
		{:else}
			<button class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
			<button class="btn btn-danger" onclick={run} disabled={busy}>
				{busy
					? `${done} of ${confirmed.length}`
					: deleteFiles
						? 'Delete with files'
						: 'Remove from library'}
			</button>
		{/if}
	{/snippet}
</Modal>

<style>
	ul {
		list-style: none;
		margin: 0 0 16px;
		padding: 0;
		max-height: 40vh;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
		cursor: pointer;
	}
	input {
		width: 20px;
		height: 20px;
		accent-color: var(--err);
	}
	.note {
		font-size: var(--fs-sm);
	}
</style>
