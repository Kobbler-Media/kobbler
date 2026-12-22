<script lang="ts">
  import type { TvShow } from '#lib/types.js';
  import { tvStatusChip, WATCHED_CHIP } from '#lib/utils/chip-mappings.js';
  import IconChip from '#lib/components/shared/IconChip.svelte';
  import MediaCard from '#lib/components/shared/MediaCard.svelte';
  import SelectCheck from '#lib/components/shared/SelectCheck.svelte';
  import { storageLabel, watchedLabel } from '#lib/utils/storage-sort.js';

  interface Props {
    show: TvShow;
    selected?: boolean;
    selectionMode?: boolean;
    showStorage?: boolean;
    onSelect: (show: TvShow, event: MouseEvent) => void;
  }

  let {
    show,
    selected = false,
    selectionMode = false,
    showStorage = false,
    onSelect
  }: Props = $props();

  const statusBadge = $derived.by(() => {
    const wanting = show.auto_want_mode && show.auto_want_mode !== 'none';
    if (wanting && show.status === 'ended') {
      return { label: 'Ended', class: 'ended' };
    }
    if (wanting) {
      return { label: 'Wanting', class: 'wanting' };
    }
    return null;
  });

  const yearDisplay = $derived(show.year ? `(${show.year})` : '');

  const aired = $derived(show.aired_episode_count ?? 0);
  const inLibrary = $derived(show.in_library_count ?? 0);
  const progressPercent = $derived(aired > 0 ? (inLibrary / aired) * 100 : 0);
  const progressTitle = $derived(
    aired > 0 ? `${inLibrary} / ${aired} aired episodes in library` : null
  );

  const posterUrl = $derived(
    show.poster_url ? `${show.poster_url}?t=${encodeURIComponent(show.updated_at || '')}` : null
  );
</script>

<MediaCard
  {posterUrl}
  placeholderIcon="tv"
  {selected}
  itemId={show.id}
  onclick={(event) => onSelect(show, event)}
>
  {#snippet posterOverlay()}
    {#if show.watched && !selectionMode}
      <span class="chip-pos-left">
        <IconChip chip={WATCHED_CHIP} />
      </span>
    {/if}
    {#if statusBadge}
      {const chip = $derived(tvStatusChip(statusBadge.class))}
      <span class="chip-pos">
        <IconChip icon={chip.icon} label={chip.label} color={chip.color} />
      </span>
    {/if}
    {#if selectionMode}
      <SelectCheck checked={selected} />
    {/if}
    {#if aired > 0}
      <div class="progress-track" title={progressTitle}>
        <div
          class={['progress-fill', { complete: progressPercent >= 100 }]}
          style="width: {Math.min(progressPercent, 100)}%"
        ></div>
      </div>
    {/if}
  {/snippet}
  <strong class="card-title">{show.title}</strong>
  {#if yearDisplay}
    <div class="card-sub">{yearDisplay}</div>
  {/if}
  {#if showStorage}
    <div class="card-sub">{storageLabel(show)}</div>
    <div class="card-sub">{watchedLabel(show, 'watched') ?? ''}</div>
  {/if}
</MediaCard>
