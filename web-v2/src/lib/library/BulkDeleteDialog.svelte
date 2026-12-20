<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { bulkDeleteTitles, type BulkDeleteResult, type LibraryKind } from '#lib/api/index.js';
	import { formatBytes } from '#lib/media/format.js';
	import { deleteTitles } from './bulkDelete.js';

	let {
		kind,
		noun,
		titles,
		onDeleted,
		onClose
	}: {
		kind: LibraryKind;
		noun: string;
		titles: { id: string; title: string; size_bytes?: number }[];
		/** The ones that went. */
		onDeleted: (ids: string[]) => void;
		onClose: () => void;
	} = $props();

	// The list behind the dialog reloads as titles go, so what was confirmed is fixed here.
	// svelte-ignore state_referenced_locally
	const confirmed = titles;
	const size = confirmed.reduce((s, t) => s + (t.size_bytes ?? 0), 0);
	const plural = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`;

	let deleteFiles = $state(false);
	let busy = $state(false);
	let done = $state(0);
	let failed = $state<BulkDeleteResult['failed']>([]);

	async function run() {
		busy = true;
		const r = await deleteTitles(
			bulkDeleteTitles,
			kind,
			confirmed.map((t) => t.id),
			deleteFiles,
			(n) => (done = n)
		);
		busy = false;
		const freed = r.bytes_freed > 0 ? `, freed ${formatBytes(r.bytes_freed)}` : '';
		if (r.error)
			toasts.error(`Deleted ${plural(r.deleted)}${freed}, then stopped`, new Error(r.error));
		else toasts.show(`Deleted ${plural(r.deleted)}${freed}`);
		const kept = new Set(r.failed.map((f) => f.id));
		onDeleted(
			confirmed
				.slice(0, done)
				.map((t) => t.id)
				.filter((id) => !kept.has(id))
		);
		failed = r.failed;
		if (!failed.length && !r.error) onClose();
	}
</script>

<Modal
	title={failed.length ? 'Some were not deleted' : `Delete ${plural(confirmed.length)}?`}
	onClose={() => !busy && onClose()}
	width="520px"
>
	<ul class="titles">
		{#if failed.length}
			{#each failed as f (f.id)}<li>
					<span>{f.title}</span><span class="reason">{f.reason}</span>
				</li>{/each}
		{:else}
			{#each confirmed as t (t.id)}<li>
					<span>{t.title}</span><span class="muted">{formatBytes(t.size_bytes) || 'No files'}</span>
				</li>{/each}
		{/if}
	</ul>
	{#if !failed.length}
		<label class="opt">
			<input type="checkbox" bind:checked={deleteFiles} disabled={busy} />
			Also delete the files and their folders from disk{size ? ` (${formatBytes(size)})` : ''}
		</label>
		<p class="muted note">
			{deleteFiles
				? `Everything else in each ${noun}'s own folder goes too. This can't be undone.`
				: 'The files stay on disk and later scans ignore them. No space is freed.'}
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
	.titles {
		list-style: none;
		margin: 0 0 16px;
		padding: 0;
		max-height: 40vh;
		overflow-y: auto;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 8px 12px;
	}
	li + li {
		border-top: 1px solid var(--line-soft);
	}
	.reason {
		color: var(--err);
	}
	.opt {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
		cursor: pointer;
	}
	.opt input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.note {
		margin-top: 4px;
		font-size: var(--fs-sm);
	}
</style>
