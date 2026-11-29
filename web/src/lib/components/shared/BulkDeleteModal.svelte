<script lang="ts">
  import { DeleteConfirmModal } from '@koblibs/ui';
  import type { BulkDeleteResult, LibraryKind } from '#lib/types.js';
  import { formatSize } from '#lib/utils/format.js';
  import { deleteTitles } from '#lib/utils/library-delete.js';
  import { totalBytes, type StorageUsage } from '#lib/utils/storage-sort.js';

  interface Props {
    kind: LibraryKind;
    noun: string;
    titles: (StorageUsage & { id: string; title: string })[];
    /** Called once something has been deleted, before the modal closes. */
    onDeleted: () => void;
    onClose: () => void;
    notify: (message: string) => void;
  }

  let { kind, noun, titles, onDeleted, onClose, notify }: Props = $props();

  // The list behind the modal reloads as titles go, so what was confirmed is fixed here.
  // svelte-ignore state_referenced_locally
  const confirmed = titles;
  const size = totalBytes(confirmed);

  let deleteFiles = $state(false);
  let done = $state(0);
  let busy = $state(false);
  let failed = $state<BulkDeleteResult['failed']>([]);

  const plural = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`;

  const confirmLabel = $derived.by(() => {
    if (failed.length > 0) return 'Close';
    if (busy) return `${done} of ${confirmed.length}`;
    return deleteFiles ? 'Delete with files' : 'Remove from library';
  });

  async function handleConfirm() {
    if (failed.length > 0) return onClose();
    busy = true;
    const result = await deleteTitles(
      kind,
      confirmed.map((t) => t.id),
      deleteFiles,
      (n) => (done = n)
    );
    busy = false;
    const freed = result.bytes_freed > 0 ? `, freed ${formatSize(result.bytes_freed)}` : '';
    const summary = `Deleted ${plural(result.deleted)}${freed}`;
    notify(result.error ? `${summary}, then stopped: ${result.error}` : summary);
    onDeleted();
    failed = result.failed;
    if (failed.length === 0) onClose();
  }
</script>

<DeleteConfirmModal
  title={failed.length > 0 ? 'Some were not deleted' : `Delete ${plural(confirmed.length)}?`}
  {confirmLabel}
  danger={failed.length === 0}
  loading={busy}
  onConfirm={handleConfirm}
  onCancel={() => {
    if (!busy) onClose();
  }}
>
  {#if failed.length > 0}
    <ul class="titles">
      {#each failed as f (f.id)}
        <li><span>{f.title}</span><span class="reason">{f.reason}</span></li>
      {/each}
    </ul>
  {:else}
    <ul class="titles">
      {#each confirmed as t (t.id)}
        <li><span>{t.title}</span><span class="size">{formatSize(t.size_bytes, '—')}</span></li>
      {/each}
    </ul>
    <label class="option">
      <input type="checkbox" bind:checked={deleteFiles} disabled={busy} />
      Also delete the files and their folders from disk{size > 0 ? ` (${formatSize(size)})` : ''}
    </label>
    <p class="note">
      {#if deleteFiles}
        Everything else in each {noun}'s own folder goes too. This cannot be undone.
      {:else}
        The files stay on disk and later scans ignore them. No space is freed.
      {/if}
    </p>
  {/if}
</DeleteConfirmModal>

<style>
  .titles {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
    max-height: 40vh;
    overflow-y: auto;
    border: 1px solid var(--ring);
    border-radius: 8px;
    font-size: 13px;
  }

  .titles li {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 6px 10px;
  }

  .titles li + li {
    border-top: 1px solid var(--ring);
  }

  .size {
    color: var(--muted);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .reason {
    color: #ef4444;
    overflow-wrap: anywhere;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    cursor: pointer;
  }

  .note {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
