<script lang="ts">
  import type { MovieExtra } from '#lib/types.js';
  import { formatDuration } from '#lib/utils/format.js';

  interface Props {
    extras: MovieExtra[];
    startingPlaybackFileId: string | null;
    onPlay: (extra: MovieExtra) => void;
  }

  let { extras, startingPlaybackFileId, onPlay }: Props = $props();

  const KIND_LABELS: Record<MovieExtra['kind'], string> = {
    extra: 'Extra',
    deleted_scene: 'Deleted scene',
    trailer: 'Trailer'
  };
</script>

<div class="extras-list">
  {#each extras as extra, i (extra.disc_playlist)}
    <div class="extra-item">
      <button
        class="icon-btn"
        title="Play"
        aria-label="Play {extra.name ?? `Extra ${i + 1}`}"
        onclick={() => onPlay(extra)}
        disabled={startingPlaybackFileId !== null}
      >
        <span class="material-icons-outlined">play_arrow</span>
      </button>
      <div class="extra-info">
        <span class="extra-name">{extra.name ?? `Extra ${i + 1}`}</span>
        <span class="extra-meta">
          {KIND_LABELS[extra.kind] ?? 'Extra'} · {formatDuration(extra.duration_seconds)}
        </span>
      </div>
    </div>
  {/each}
</div>

<style>
  .extras-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .extra-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    background: var(--bg-2);
    border-radius: 10px;
    border: 1px solid var(--ring);
  }

  .extra-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .extra-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .extra-meta {
    font-size: 11px;
    color: var(--muted);
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--ring);
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .icon-btn :global(.material-icons-outlined) {
    font-size: 16px;
  }

  .icon-btn:hover:not(:disabled) {
    background: var(--bg);
    color: var(--ink);
  }
</style>
