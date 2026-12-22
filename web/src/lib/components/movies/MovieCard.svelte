<script lang="ts">
  import type { Movie } from '#lib/types.js';
  import { movieStatusChip, WATCHED_CHIP } from '#lib/utils/chip-mappings.js';
  import IconChip from '#lib/components/shared/IconChip.svelte';
  import MediaCard from '#lib/components/shared/MediaCard.svelte';
  import SelectCheck from '#lib/components/shared/SelectCheck.svelte';
  import { storageLabel, watchedLabel } from '#lib/utils/storage-sort.js';
  import { isActivelyWanted } from '#lib/utils/want-status.js';

  interface Props {
    movie: Movie;
    selected: boolean;
    selectionMode?: boolean;
    showStorage?: boolean;
    onSelect: (movie: Movie, event: MouseEvent) => void;
  }

  let { movie, selected, selectionMode = false, showStorage = false, onSelect }: Props = $props();

  const isWanted = $derived(isActivelyWanted(movie.want_status));

  const statusBadge = $derived.by(() => {
    if (isWanted) return { label: 'Wanted', class: 'wanted' };
    if (movie.is_in_library) return null;
    return { label: 'Missing', class: 'pending' };
  });

  const posterUrl = $derived(
    movie.poster_url ? `${movie.poster_url}?t=${encodeURIComponent(movie.updated_at || '')}` : ''
  );
</script>

<MediaCard
  {posterUrl}
  placeholderIcon="movie"
  {selected}
  wanted={isWanted}
  itemId={movie.id}
  onclick={(event) => onSelect(movie, event)}
>
  {#snippet posterOverlay()}
    {#if selectionMode}
      <SelectCheck checked={selected} />
    {:else if movie.watched === true}
      <span class="chip-pos-left">
        <IconChip chip={WATCHED_CHIP} />
      </span>
    {/if}
    {#if statusBadge}
      {const chip = $derived(movieStatusChip(statusBadge.class))}
      <span class="chip-pos">
        <IconChip icon={chip.icon} label={chip.label} color={chip.color} />
      </span>
    {/if}
  {/snippet}
  <strong class="card-title">{movie.title}</strong>
  {#if movie.year}
    <div class="card-sub">{movie.year}</div>
  {/if}
  {#if movie.genres?.length > 0}
    <div class="card-accent">{movie.genres.slice(0, 2).join(', ')}</div>
  {/if}
  {#if showStorage}
    <div class="card-sub">{storageLabel(movie)}</div>
    <div class="card-sub">{watchedLabel(movie, 'watched') ?? ''}</div>
  {/if}
</MediaCard>
