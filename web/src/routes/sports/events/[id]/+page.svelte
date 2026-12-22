<script lang="ts">
  import { getAuthState } from '#lib/stores/auth.svelte.js';
  const authState = getAuthState();
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import ContentPageView from '#lib/components/ContentPageView.svelte';
  import { isActivelyWanted } from '#lib/utils/want-status.js';
  import MoveFileModal from '#lib/components/shared/MoveFileModal.svelte';
  import EpisodeForm from '#lib/components/tv/EpisodeForm.svelte';
  import type { EpisodeFormData } from '#lib/components/tv/EpisodeForm.svelte';
  import type { SearchSelectItem } from '@koblibs/ui';
  import ReleaseSearchModal from '#lib/components/ReleaseSearchModal.svelte';
  import { showMessage } from '#lib/context/app.svelte.js';
  import { getStatsState } from '#lib/stores/stats.svelte.js';
  import * as api from '#lib/api/client.js';
  import {
    getEpisodeWatchState,
    updateEpisodeWatchState,
    deleteEpisodeFile,
    rejectDownload,
    replaceFile
  } from '#lib/api/client.js';
  import { usePlayback } from '#lib/composables/usePlayback.svelte.js';
  import { useStreamPlayback } from '#lib/composables/useStreamPlayback.svelte.js';
  import VideoPlayer from '#lib/components/VideoPlayer/VideoPlayer.svelte';
  import PlaybackArea from '#lib/components/shared/PlaybackArea.svelte';
  import HeroActions from '#lib/components/shared/HeroActions.svelte';
  import MetaLine from '#lib/components/shared/MetaLine.svelte';
  import { formatCalendarDate } from '#lib/utils/format.js';
  import FilesList from '#lib/components/shared/FilesList.svelte';
  import EntityHero from '#lib/components/shared/EntityHero.svelte';
  import StreamPlaybackOverlays from '#lib/components/StreamPlaybackOverlays.svelte';
  import type { TvEpisode, TvEpisodeFile, TvWatchState, TvSeason, TvShow } from '#lib/types.js';

  let event = $state<TvEpisode | null>(null);
  let files = $state<TvEpisodeFile[]>([]);
  let watchState = $state<TvWatchState | null>(null);
  let parentSeason = $state<TvSeason | null>(null);
  let parentLeague = $state<TvShow | null>(null);
  let loading = $state(true);
  let loadingWatch = $state(false);
  let editing = $state(false);
  let saving = $state(false);
  let deleting = $state(false);
  let deletingFileId = $state<string | null>(null);
  let rejecting = $state(false);
  let showReleaseSearch = $state(false);
  let movingFileId = $state<string | null>(null);
  let siblingEvents = $state<SearchSelectItem[]>([]);
  let formValid = $state(false);
  let triggerSave = $state<(() => void) | undefined>();

  const stats = getStatsState();
  const eventId = $derived(page.params.id);

  const playback = usePlayback({
    mediaType: 'episode',
    refreshWatchState: async () => {
      if (event) watchState = await getEpisodeWatchState(event.id);
    }
  });

  const stream = useStreamPlayback({
    mediaType: 'episode',
    getMediaId: () => event?.id ?? '',
    getSearchParams: () => ({ episode_id: event?.id }),
    getResumePosition: () => watchState?.position_seconds ?? undefined,
    getEstimatedDuration: () => (event?.runtime ? event.runtime * 60 : undefined),
    playback,
    onMessage: showMessage
  });

  async function loadEvent(id: string) {
    loading = true;
    try {
      const [ev, f, ws] = await Promise.all([
        api.getSportsEvent(id),
        api.getSportsEventFiles(id),
        getEpisodeWatchState(id)
      ]);
      event = ev;
      files = f;
      watchState = ws;

      // Load parent season and league for hero display
      if (ev.season_id) {
        try {
          const season = await api.getSportsSeason(ev.season_id);
          parentSeason = season;
          if (season.show_id) {
            parentLeague = await api.getSportsLeague(season.show_id);
          }
        } catch {
          /* Non-critical */
        }
      }
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to load event');
    } finally {
      loading = false;
    }
  }

  const handleBack = () => {
    if (event?.season_id) {
      goto(`/sports/seasons/${event.season_id}`);
    } else {
      goto('/sports');
    }
  };

  async function handleWant() {
    if (!event) return;
    try {
      await api.wantSportsEvent(event.id);
      showMessage('Event added to wanted');
      await loadEvent(event.id);
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to want event');
    }
  }

  async function handleUnwant() {
    if (!event) return;
    try {
      await api.unwantSportsEvent(event.id);
      showMessage('Event removed from wanted');
      await loadEvent(event.id);
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to unwant event');
    }
  }

  const handleEdit = () => {
    editing = true;
  };

  const handleEditCancel = () => {
    editing = false;
  };

  const handleEditDelete = async () => {
    if (!event) return;
    if (!confirm('Delete this event? This cannot be undone.')) return;
    deleting = true;
    try {
      const seasonId = event.season_id;
      await api.deleteSportsEvent(event.id);
      showMessage('Event deleted');
      if (seasonId) {
        goto(`/sports/seasons/${seasonId}`);
      } else {
        goto('/sports');
      }
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to delete event');
    } finally {
      deleting = false;
    }
  };

  const handleClose = () => handleBack();

  const handleSave = async (data: EpisodeFormData, stillFile?: File) => {
    if (!event) return;
    saving = true;
    try {
      await api.updateSportsEvent(event.id, { ...data });
      if (stillFile) {
        await api.uploadSportsEventStill(event.id, stillFile);
      }
      showMessage('Event updated');
      editing = false;
      await loadEvent(event.id);
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to update event');
    } finally {
      saving = false;
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    if (!confirm('Delete this event? This cannot be undone.')) return;
    deleting = true;
    try {
      const seasonId = event.season_id;
      await api.deleteSportsEvent(event.id);
      showMessage('Event deleted');
      if (seasonId) {
        goto(`/sports/seasons/${seasonId}`);
      } else {
        goto('/sports');
      }
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to delete event');
    } finally {
      deleting = false;
    }
  };

  async function handleMoveFile(fileId: string) {
    if (!event?.season_id) return;
    try {
      const season = await api.getSportsSeason(event.season_id);

      siblingEvents = season.episodes
        .filter((ep) => ep.id !== event!.id)
        .map((ep) => ({
          value: ep.id,
          label: ep.title || `Event ${ep.episode_sort_order}`
        }));
      movingFileId = fileId;
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Failed to load sibling events');
    }
  }

  async function doMoveFile(targetEventId: string) {
    if (!event || !movingFileId) return;
    await api.moveSportsEventFile(event.id, movingFileId, targetEventId);
    await loadEvent(event.id);
  }

  async function toggleWatched() {
    if (!event) return;
    loadingWatch = true;
    try {
      const newWatched = !watchState?.watched;
      const result = await updateEpisodeWatchState(event.id, {
        watched: newWatched,
        watched_at: newWatched ? new Date().toISOString() : null
      });
      watchState = {
        id: result.id,
        episode_id: event.id,
        user_id: '',
        watched: newWatched,
        watched_at: newWatched ? new Date().toISOString() : null,
        position_seconds: watchState?.position_seconds ?? null,
        rating: watchState?.rating ?? null,
        created_at: watchState?.created_at ?? new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      showMessage(newWatched ? 'Marked as watched' : 'Marked as unwatched');
    } catch {
      showMessage('Failed to update watch state');
    } finally {
      loadingWatch = false;
    }
  }

  async function handleDeleteFile(fileId: string) {
    if (!event) return;
    if (!confirm('Delete this file? This cannot be undone.')) return;
    deletingFileId = fileId;
    try {
      await deleteEpisodeFile(event.id, fileId);
      files = files.filter((f) => f.id !== fileId);
      showMessage('File deleted');
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      deletingFileId = null;
    }
  }

  async function handleReplace(fileId: string) {
    if (!event) return;
    if (!confirm('Replace this file? The current file will be deleted and a new search started.'))
      return;
    try {
      await replaceFile('tv_episode', event.id, fileId);
      showMessage('Replacement search started');
      await loadEvent(event.id);
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Replace failed');
    }
  }

  async function handleRejectAndResearch() {
    if (!event) return;
    rejecting = true;
    try {
      await rejectDownload('tv_episode', event.id);
      showMessage('Download rejected — searching for new release');
      showReleaseSearch = true;
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Reject failed');
    } finally {
      rejecting = false;
    }
  }

  onMount(() => {
    if (eventId) {
      loadEvent(eventId).then(() => {
        if (files.length > 0) {
          playback.preWarm(files[0].id, watchState?.position_seconds ?? undefined);
        } else {
          stream.preWarmStream();
        }
      });
    }
    return () => playback.teardownPreWarm();
  });

  $effect(() => {
    if (eventId && (!event || event.id !== eventId)) loadEvent(eventId);
  });
</script>

<svelte:head>
  <title>{event?.title || `Event ${event?.episode_sort_order ?? ''}`} — Kobbler</title>
</svelte:head>

{#if loading && !event}
  <div class="loading-state"><p>Loading event...</p></div>
{:else if event && editing}
  <ContentPageView
    noHeader={true}
    noPadding={true}
    pageBackdropUrl={event.still_url || parentLeague?.backdrop_url}
    onClose={handleClose}
  >
    {#snippet headerActions()}
      <button
        type="button"
        class="glass-btn active"
        onclick={handleEditCancel}
        title="Editing (click to cancel)"
      >
        <span class="material-icons-outlined">edit</span>
      </button>
      <button type="button" class="glass-btn" onclick={handleClose} title="Close">
        <span class="material-icons-outlined">close</span>
      </button>
    {/snippet}

    <div class="edit-hero">
      <div class="edit-hero-content">
        <h2 class="edit-hero-title">
          Editing: {event.title || `Event ${event.episode_sort_order}`}
        </h2>
      </div>
    </div>

    <div class="page-container">
      <EpisodeForm
        episode={event}
        hideFooter
        bind:requestSave={triggerSave}
        bind:canSave={formValid}
        onSave={handleSave}
        onCancel={handleEditCancel}
        onDelete={authState.isAdmin ? handleEditDelete : undefined}
        {saving}
        {deleting}
      />
    </div>

    {#snippet footer()}
      <div class="edit-footer">
        {#if authState.isAdmin}
          <button
            type="button"
            class="btn btn-danger"
            onclick={handleEditDelete}
            disabled={deleting || saving}
          >
            <span class="material-icons-outlined">delete</span>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        {/if}
        <div class="spacer"></div>

        <button type="button" class="btn btn-sec" onclick={handleEditCancel} disabled={saving}>
          Cancel
        </button>

        <button
          type="button"
          class="btn btn-primary"
          onclick={() => triggerSave?.()}
          disabled={!formValid || saving}
        >
          <span class="material-icons-outlined">save</span>
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    {/snippet}
  </ContentPageView>
{:else if event}
  <ContentPageView
    noHeader={true}
    noPadding={true}
    pageBackdropUrl={event.still_url || parentLeague?.backdrop_url}
    onBack={handleBack}
    onClose={handleBack}
    onEdit={handleEdit}
  >
    <EntityHero
      title={event.title || `Event ${event.episode_sort_order}`}
      coverUrl={event.still_url}
      backdropUrl={parentLeague?.backdrop_url}
      description={event.description}
    >
      {#snippet meta()}
        <MetaLine>
          {#if parentLeague}
            <a href="/sports/{parentLeague.id}" class="breadcrumb-link">{parentLeague.title}</a>
          {/if}
          {#if parentSeason}
            <a href="/sports/seasons/{parentSeason.id}" class="breadcrumb-link">
              Season {parentSeason.season_sort_order}
            </a>
          {/if}

          <span>Event {event!.episode_sort_order}</span>

          {#if event!.air_date}
            <span>{formatCalendarDate(event!.air_date)}</span>
          {/if}

          {#if event!.runtime}
            <span>{event!.runtime}m</span>
          {/if}
        </MetaLine>
      {/snippet}

      {#snippet actions()}
        <HeroActions
          actions={[
            {
              label: watchState?.watched ? 'Watched' : 'Not Watched',
              icon: watchState?.watched ? 'visibility' : 'visibility_off',
              active: watchState?.watched ?? false,
              busy: loadingWatch,
              pinned: true,
              onSelect: toggleWatched
            },

            authState.canManageContent &&
              (isActivelyWanted(event!.want_status)
                ? {
                    label: 'Remove from Wanted',
                    icon: 'close',
                    onSelect: handleUnwant
                  }
                : !event!.is_in_library && {
                    label: 'Want',
                    icon: 'bookmark_add',
                    tone: 'primary',
                    onSelect: handleWant
                  }),
            authState.canManageContent &&
              stats.stats.kobload_configured && {
                label: 'Search Releases',
                icon: 'search',
                onSelect: () => (showReleaseSearch = true)
              },
            authState.isAdmin && {
              label: 'Delete',
              icon: 'delete',
              tone: 'danger',
              iconOnly: true,
              onSelect: handleDelete
            }
          ]}
        >
          {#snippet primary()}
            {#if files.length > 0}
              <PlaybackArea
                positionSeconds={watchState?.position_seconds ?? null}
                totalSeconds={event!.runtime ? event!.runtime * 60 : null}
                watched={watchState?.watched ?? false}
                loading={playback.startingFileId !== null}
                variant="hero"
                onPlay={() =>
                  playback.play(files[0].id, undefined, watchState?.position_seconds ?? undefined)}
              />
            {:else if stats.stats.kobload_configured}
              <PlaybackArea
                mode="stream"
                positionSeconds={watchState?.position_seconds ?? null}
                totalSeconds={event!.runtime ? event!.runtime * 60 : null}
                watched={watchState?.watched ?? false}
                loading={stream.busy}
                variant="hero"
                onPlay={stream.autoPlay}
                onPickStream={stream.openModal}
              />
            {/if}
          {/snippet}
        </HeroActions>
      {/snippet}
    </EntityHero>

    <div class="full-page-main-grid page-container">
      <div class="details-column">
        {#if parentLeague || parentSeason}
          <div class="section card-section">
            <div class="label">Breadcrumb</div>
            <div class="breadcrumb-row">
              {#if parentLeague}
                <a href="/sports/{parentLeague.id}" class="breadcrumb-link">{parentLeague.title}</a>
              {/if}
              {#if parentLeague && parentSeason}
                <span class="material-icons-outlined breadcrumb-arrow">chevron_right</span>
              {/if}
              {#if parentSeason}
                <a href="/sports/seasons/{parentSeason.id}" class="breadcrumb-link">
                  Season {parentSeason.season_sort_order}
                </a>
              {/if}
            </div>
          </div>
        {/if}
      </div>

      <div class="actions-column side-first">
        {#if files.length > 0}
          <div class="section card-section">
            <div class="label">Files</div>
            <FilesList
              {files}
              noun="event"
              {deletingFileId}
              startingPlaybackFileId={playback.startingFileId}
              onPlay={(fileId) => playback.play(fileId)}
              onDelete={authState.isAdmin ? handleDeleteFile : undefined}
              onMove={handleMoveFile}
              onReplace={authState.isAdmin ? handleReplace : undefined}
              onSearchReleases={authState.canManageContent && stats.stats.kobload_configured
                ? () => (showReleaseSearch = true)
                : undefined}
              onRejectAndResearch={handleRejectAndResearch}
              {rejecting}
            />
          </div>
        {/if}
      </div>
    </div>
  </ContentPageView>
{/if}

{#if playback.isActive && event}
  <VideoPlayer
    sessionResponse={playback.session}
    creationParams={playback.session
      ? {
          media_type: 'episode',
          file_id: playback.playingFileId!,
          capabilities: playback.capabilities!
        }
      : undefined}
    mediaId={event.id}
    mediaInfo={{
      title: parentLeague?.title ?? event.title ?? '',
      subtitle: event.title || `Event ${event.episode_sort_order}`,
      seasonId: event.season_id,
      artworkUrl: event.still_url ?? parentLeague?.poster_url ?? undefined
    }}
    initialPosition={watchState?.position_seconds ?? undefined}
    onClose={stream.cancel}
    {...stream.playerProps}
  />
{/if}

<StreamPlaybackOverlays {stream} />

{#if showReleaseSearch && event}
  <ReleaseSearchModal
    entityTitle={event.title || `Event ${event.episode_sort_order}`}
    onClose={() => (showReleaseSearch = false)}
    searchFn={(query, scope) => api.searchSportsEventReleases(event!.id, query || undefined, scope)}
    scopeLabel="sports"
    smartSearchFn={() => api.searchSportsEventReleases(event!.id)}
    queueFn={async (release, source) => {
      await api.queueSportsEventRelease(event!.id, source, release);
      await loadEvent(event!.id);
    }}
    wantFn={async () => {
      await api.wantSportsEvent(event!.id);
      await loadEvent(event!.id);
    }}
  />
{/if}

{#if movingFileId}
  <MoveFileModal
    title="Move File to Event"
    items={siblingEvents}
    onMove={doMoveFile}
    onClose={() => (movingFileId = null)}
  />
{/if}

<style>
  .loading-state {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 200px;
    color: var(--muted);
  }

  .edit-hero {
    position: relative;
    z-index: 1;
    padding: 40px 32px 24px;
  }

  .edit-hero-content {
    max-width: 800px;
    margin: 0 auto;
  }

  .edit-hero-title {
    margin: 0;
    font-size: 24px;
    font-weight: 800;
    color: var(--ink);
  }

  .edit-footer {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 32px;
    background: var(--card);
    border-top: 1px solid var(--ring);
  }

  .spacer {
    flex: 1;
  }

  .btn-sec {
    background: var(--bg-2);
    border: 1px solid var(--ring);
    color: var(--ink);
  }

  .btn-danger {
    background: transparent;
    border: 1px solid var(--ring);
    color: var(--error, #ef4444);
  }

  .btn-danger:hover {
    background: rgba(239, 68, 68, 0.1);
    border-color: var(--error, #ef4444);
  }

  .card-section {
    background: var(--card);
    border: 1px solid var(--ring);
    border-radius: 16px;
    padding: 24px;
  }

  .label {
    font-size: 11px;
    font-weight: 800;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.1em;
    margin-bottom: 12px;
  }

  .breadcrumb-link {
    color: var(--accent);
    text-decoration: none;
    font-weight: 600;
  }

  .breadcrumb-link:hover {
    text-decoration: underline;
  }

  .breadcrumb-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }

  .breadcrumb-arrow {
    font-size: 18px;
    color: var(--muted);
    opacity: 0.5;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-radius: 100px;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    border: none;
    transition: all 0.2s;
  }

  .btn-primary {
    background: var(--accent);
    color: var(--bg);
  }
</style>
