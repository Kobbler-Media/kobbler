<script lang="ts">
  import type { Snippet } from 'svelte';
  import { formatSize } from '#lib/utils/format.js';

  interface Props {
    count: number;
    bytes: number;
    onSelectAll: () => void;
    onClear: () => void;
    onDelete?: () => void;
    children?: Snippet;
  }

  let { count, bytes, onSelectAll, onClear, onDelete, children }: Props = $props();
</script>

<div class="selection-bar">
  <div class="selection-info">
    <span>{count} selected{bytes > 0 ? ` · ${formatSize(bytes)}` : ''}</span>
    <span class="hint">shift-click for a range</span>
    <button class="btn-link" type="button" onclick={onSelectAll}>Select all loaded</button>
    <button class="btn-link" type="button" onclick={onClear}>Clear</button>
  </div>
  <div class="selection-controls">
    {@render children?.()}
    {#if onDelete}
      <button class="btn-delete" type="button" disabled={count === 0} onclick={onDelete}>
        <span class="material-icons-outlined">delete_outline</span>
        Delete
      </button>
    {/if}
  </div>
</div>

<style>
  .selection-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 16px;
    background: var(--card);
    border: 1px solid var(--accent-dim);
    border-radius: 10px;
    margin-bottom: 16px;
    position: sticky;
    top: 8px;
    z-index: 5;
  }

  .selection-info {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 13px;
    font-weight: 600;
  }

  .hint {
    color: var(--muted);
    font-size: 12px;
    font-weight: 400;
  }

  .btn-link {
    background: none;
    border: none;
    color: var(--accent);
    cursor: pointer;
    font-size: 12px;
    text-decoration: underline;
    padding: 0;
  }

  .btn-link:hover {
    opacity: 0.8;
  }

  .selection-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .btn-delete {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid rgba(239, 68, 68, 0.4);
    background: transparent;
    color: #ef4444;
    font-weight: 600;
    font-size: 12px;
    cursor: pointer;
  }

  .btn-delete .material-icons-outlined {
    font-size: 16px;
  }

  .btn-delete:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.12);
  }

  .btn-delete:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  @media (max-width: 768px) {
    .selection-bar {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }

    .hint {
      display: none;
    }
  }
</style>
