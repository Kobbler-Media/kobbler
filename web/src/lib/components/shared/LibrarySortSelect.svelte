<script lang="ts" generics="T extends string">
  import {
    STORAGE_SORTS,
    isStorageSort,
    nextSortOptions,
    withSortAt,
    type StorageSortValue
  } from '#lib/utils/storage-sort.js';

  interface Props {
    value: T | StorageSortValue;
    /** The section's own orders, listed ahead of the storage ones. */
    options: { value: T; label: string }[];
    disabled?: boolean;
    onChange: (value: T | StorageSortValue) => void;
  }

  let { value, options, disabled = false, onChange }: Props = $props();

  const keys = $derived(value.split(','));
  const levels = $derived(
    isStorageSort(value)
      ? [...keys.slice(1), ''].map((key, i) => ({
          key,
          level: i + 1,
          options: nextSortOptions(keys.slice(0, i + 1).join(','))
        }))
      : []
  );

  function change(level: number, key: string) {
    onChange(withSortAt(value, level, key) as T | StorageSortValue);
  }
</script>

<div class="sort-stack">
  <select
    class="sort-select"
    aria-label="Sort by"
    value={keys[0]}
    {disabled}
    onchange={(e) => change(0, e.currentTarget.value)}
  >
    {#each [...options, ...STORAGE_SORTS] as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
  {#each levels as { key, level, options: further } (level)}
    {#if further.length > 0}
      <select
        class="sort-select"
        aria-label="Then by"
        title="Earlier choices group into bands first: sizes by doubling, dates by year"
        value={key}
        {disabled}
        onchange={(e) => change(level, e.currentTarget.value)}
      >
        <option value="">{key ? 'None' : 'then by…'}</option>
        {#each further as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    {/if}
  {/each}
</div>

<style>
  .sort-stack {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sort-select {
    appearance: none;
    background: var(--card);
    border: 1px solid var(--ring);
    border-radius: 6px;
    padding: 6px 28px 6px 10px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%23888'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 8px center;
  }

  .sort-select:hover:not(:disabled) {
    color: var(--ink);
    border-color: var(--accent);
  }

  .sort-select:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
