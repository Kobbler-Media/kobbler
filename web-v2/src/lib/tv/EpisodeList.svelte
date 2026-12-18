<script lang="ts">
	import * as api from '#lib/api/index.js';
	import type { BulkEpisodeAction, TvEpisode, TvSeason } from '#lib/api/types.js';
	import { Confirm, BulkBar, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { invalidateAll } from '$app/navigation';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { toggleSelection } from '#lib/library/selection.js';
	import EpisodeRow from './EpisodeRow.svelte';
	import {
		episodeCode,
		seasonLabel,
		seasonSubtitle,
		sortedSeasons,
		unwantMessage
	} from './episodes.js';
	import { bulkDone, deleteConfirm, selectionText, tally, wantFirst } from './episodeBulk.js';
	import { releaseQuery } from './files.js';
	import { act } from './act.js';

	let {
		seasons,
		showTitle,
		fallbackArt,
		seasonId = $bindable(),
		picker = true
	}: {
		seasons: TvSeason[];
		showTitle: string;
		fallbackArt?: string | null;
		seasonId?: string;
		picker?: boolean;
	} = $props();

	type Destroy = 'delete_files' | 'delete_episodes';

	const ordered = $derived(sortedSeasons(seasons));
	const season = $derived(ordered.find((s) => s.id === seasonId) ?? ordered[0]);
	const episodes = $derived(
		[...(season?.episodes ?? [])].sort((a, b) => a.episode_sort_order - b.episode_sort_order)
	);
	const where = $derived(season ? seasonLabel(season) : '');
	const all = $derived(tally(episodes));

	let selecting = $state(false);
	let picked = $state(new Set<string>());
	let anchor = $state<string | null>(null);
	let busy = $state(false);
	let releaseFor = $state<TvEpisode | null>(null);
	let deleteFor = $state<TvEpisode | null>(null);
	/** A destructive action waiting for its confirm, over the selection or the whole season. */
	let pending = $state<{ action: Destroy; ids: string[] } | null>(null);

	const chosen = $derived(episodes.filter((e) => picked.has(e.id)));
	const sel = $derived(tally(chosen));
	const selText = $derived(
		sel.count
			? selectionText(sel, where)
			: { count: 'Nothing selected', detail: 'Tap episodes to pick them. Shift-click picks a run.' }
	);
	const pendingText = $derived(
		pending
			? deleteConfirm(
					pending.action,
					tally(episodes.filter((e) => pending!.ids.includes(e.id))),
					where,
					showTitle
				)
			: null
	);

	// A different season (or show) is a different list: drop the selection. Only the id is
	// tracked, so a reload of the same season after a write keeps the selection alone.
	const currentId = $derived(season?.id);
	$effect(() => {
		void currentId;
		stop();
	});

	function stop() {
		selecting = false;
		picked = new Set();
		anchor = null;
	}

	function toggle(id: string, shift = false) {
		picked = toggleSelection(
			picked,
			episodes.map((e) => e.id),
			id,
			anchor,
			shift
		);
		anchor = id;
	}

	function startWith(id: string) {
		selecting = true;
		picked = new Set([id]);
		anchor = id;
	}

	function selectAll() {
		selecting = true;
		picked = new Set(episodes.map((e) => e.id));
	}

	async function run(action: BulkEpisodeAction, ids: string[]) {
		if (!ids.length || busy) return;
		busy = true;
		try {
			const r = await api.bulkEpisodeAction(ids, action);
			toasts.show(bulkDone(action, r));
			stop();
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = false;
		}
	}

	const ids = (eps: TvEpisode[]) => eps.map((e) => e.id);

	function seasonWatched(v: boolean) {
		if (!season) return;
		void act(
			() => api.bulkUpdateSeasonWatchState(season.id, v),
			(r) =>
				`Marked ${r.updated_count} episode${r.updated_count === 1 ? '' : 's'} ${v ? 'watched' : 'unwatched'}`,
			'Could not update watched state'
		);
	}
</script>

{#if ordered.length === 0}
	<p class="empty">No seasons yet.</p>
{:else if season}
	{#if picker && ordered.length > 1}
		<div class="seasons" role="tablist" aria-label="Seasons">
			{#each ordered as s (s.id)}
				<button
					role="tab"
					class="chip"
					aria-selected={s.id === season.id}
					onclick={() => (seasonId = s.id)}
				>
					{seasonLabel(s)}
				</button>
			{/each}
		</div>
	{/if}

	<div class="head">
		<h2>
			{#if picker}<a href={route('/tv/seasons/[id]', { id: season.id })}>
					{where}
				</a>{:else}Episodes{/if}
			{#if picker && seasonSubtitle(season)}<span class="sub">{seasonSubtitle(season)}</span>{/if}
		</h2>
		<p class="muted small">
			{joinMeta(
				`${all.count} episode${all.count === 1 ? '' : 's'}`,
				all.onDisk && all.onDisk < all.count ? `${all.onDisk} on disk` : null,
				all.bytes ? formatBytes(all.bytes) : null,
				all.watched ? `${all.watched} watched` : null
			)}
		</p>
	</div>

	{#if episodes.length}
		<div class="acts" role="toolbar" aria-label="{where} actions">
			{#if selecting}
				<button class="pill on" aria-pressed="true" onclick={stop}>Done selecting</button>
			{:else}
				<button class="pill" onclick={() => (selecting = true)}>Select</button>
			{/if}
			<button class="pill" onclick={selectAll}>Select all {all.count}</button>
			{#if all.watched < all.count}
				<button class="pill" onclick={() => seasonWatched(true)}>Mark season watched</button>
			{:else}
				<button class="pill" onclick={() => seasonWatched(false)}>Mark season unwatched</button>
			{/if}
			{#if auth.canManage}
				{#if all.missing}
					<button
						class="pill"
						onclick={() =>
							act(
								() => api.wantSeason(season.id),
								`Wanted the missing episodes of ${where}`,
								'Could not want this season'
							)}
					>
						Want season · {all.missing}
					</button>
				{/if}
				{#if all.wanted}
					<button
						class="pill"
						onclick={() =>
							act(
								() => api.unwantSeason(season.id),
								(r) => unwantMessage(r, 'season'),
								'Could not unwant this season'
							)}
					>
						Unwant season · {all.wanted}
					</button>
				{/if}
				{#if auth.isAdmin}
					<span class="sep" aria-hidden="true"></span>
					{#if all.onDisk}
						<button
							class="pill danger"
							onclick={() =>
								(pending = {
									action: 'delete_files',
									ids: ids(episodes.filter((e) => e.is_in_library))
								})}
						>
							Delete files…
						</button>
					{/if}
					<button
						class="pill danger"
						onclick={() => (pending = { action: 'delete_episodes', ids: ids(episodes) })}
					>
						Delete episodes…
					</button>
				{/if}
			{/if}
		</div>
	{/if}

	{#if episodes.length === 0}
		<p class="empty">No episodes in this season yet.</p>
	{:else}
		<ul class="list" class:selecting>
			{#each episodes as e (e.id)}
				<EpisodeRow
					episode={e}
					{season}
					{fallbackArt}
					{selecting}
					selected={picked.has(e.id)}
					ontoggle={(shift) => toggle(e.id, shift)}
					onlongpress={() => startWith(e.id)}
					onrelease={() => (releaseFor = e)}
					ondeletefiles={auth.isAdmin ? () => (deleteFor = e) : undefined}
				/>
			{/each}
		</ul>
	{/if}

	{#if selecting}
		<BulkBar label="Selected episodes" count={selText.count} detail={selText.detail} onClear={stop}>
			{#snippet actions()}
				{#if auth.canManage}
					<button
						class="btn {wantFirst(sel) ? 'btn-primary' : 'btn-quiet'}"
						disabled={busy || !sel.missing}
						onclick={() => run('want', ids(chosen))}
					>
						{sel.missing ? `Want ${sel.missing}` : 'Want'}
					</button>
				{/if}
				<button
					class="btn {wantFirst(sel) || !auth.canManage ? 'btn-quiet' : 'btn-primary'}"
					disabled={busy || !sel.count || sel.watched === sel.count}
					onclick={() => run('mark_watched', ids(chosen))}
				>
					Mark watched
				</button>
				{#if !auth.canManage}
					<button
						class="btn btn-quiet"
						disabled={busy || !sel.watched}
						onclick={() => run('mark_unwatched', ids(chosen))}
					>
						Mark unwatched
					</button>
				{/if}
			{/snippet}
			{#snippet more()}
				{#if auth.canManage}
					<button
						role="menuitem"
						disabled={busy || !sel.wanted}
						onclick={() => run('unwant', ids(chosen))}
					>
						Unwant<span class="hint">
							{sel.wanted
								? `Stop looking for ${sel.wanted} episode${sel.wanted === 1 ? '' : 's'}`
								: 'Nothing selected is wanted'}
						</span>
					</button>
					<button
						role="menuitem"
						disabled={busy || !sel.watched}
						onclick={() => run('mark_unwatched', ids(chosen))}
					>
						Mark unwatched<span class="hint">
							{sel.watched ? `${sel.watched} marked watched now` : 'None are marked watched'}
						</span>
					</button>
				{/if}
				{#if auth.isAdmin}
					<hr />
					<button
						role="menuitem"
						class="danger"
						disabled={busy || !sel.onDisk}
						onclick={() =>
							(pending = {
								action: 'delete_files',
								ids: ids(chosen.filter((e) => e.is_in_library))
							})}
					>
						Delete files…<span class="hint">
							{sel.onDisk
								? `${sel.onDisk} file${sel.onDisk === 1 ? '' : 's'}, frees ${formatBytes(sel.bytes)}`
								: 'No files on disk in this selection'}
						</span>
					</button>
					<button
						role="menuitem"
						class="danger"
						disabled={busy || !sel.count}
						onclick={() => (pending = { action: 'delete_episodes', ids: ids(chosen) })}
					>
						Delete episodes…<span class="hint">
							Remove {sel.count} episode{sel.count === 1 ? '' : 's'} from the show
						</span>
					</button>
				{/if}
			{/snippet}
		</BulkBar>
	{/if}
{/if}

{#if releaseFor && season}
	{@const e = releaseFor}
	<ReleaseDialog
		entityTitle={releaseQuery(showTitle, season.season_identifier, e.episode_identifier)}
		scopeLabel="TV"
		searchFn={(q, scope) => api.searchEpisodeReleases(e.id, q, scope)}
		smartSearchFn={() => api.searchEpisodeReleases(e.id)}
		queueFn={async (r, source) => {
			await api.queueEpisodeRelease(e.id, r as unknown as Record<string, unknown>, source);
			await invalidateAll();
		}}
		wantFn={e.is_in_library
			? undefined
			: async () => {
					await api.wantEpisode(e.id);
					await invalidateAll();
				}}
		onClose={() => (releaseFor = null)}
	/>
{/if}

{#if deleteFor && season}
	{@const e = deleteFor}
	<Confirm
		title="Delete the file for {episodeCode(season, e)}?"
		message={`The episode's video file is deleted from disk${e.file?.file_size ? `, freeing ${formatBytes(e.file.file_size)}` : ''}. The episode stays in the list. This can't be undone.`}
		confirmLabel="Delete file"
		onCancel={() => (deleteFor = null)}
		onConfirm={async () => {
			const r = await api.bulkEpisodeAction([e.id], 'delete_files');
			deleteFor = null;
			toasts.show(r.files_deleted ? 'File deleted' : 'There was no file to delete');
			await invalidateAll();
		}}
	/>
{/if}

{#if pending && pendingText}
	{@const p = pending}
	<Confirm
		{...pendingText}
		onCancel={() => (pending = null)}
		onConfirm={async () => {
			await run(p.action, p.ids);
			pending = null;
		}}
	/>
{/if}

<style>
	.seasons {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding: 2px 2px 14px;
		scrollbar-width: none;
	}
	.chip {
		flex: none;
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: var(--pill);
		background: var(--elev1);
		color: var(--text-md);
		font-weight: 600;
		border: 1px solid transparent;
	}
	.chip:hover {
		background: var(--elev2);
	}
	.chip[aria-selected='true'] {
		background: var(--text-hi);
		color: var(--bg);
	}
	.head {
		margin: 8px 0 10px;
	}
	h2 {
		font-size: var(--fs-xl);
		display: flex;
		align-items: baseline;
		gap: 10px;
		flex-wrap: wrap;
	}
	h2 a:hover {
		color: var(--action);
	}
	.sub {
		font-size: var(--fs-md);
		font-weight: 500;
		color: var(--text-lo);
	}
	.small {
		font-size: var(--fs-sm);
		margin: 2px 0 0;
	}
	.acts {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	.pill {
		flex: none;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		color: var(--text-hi);
		font-weight: 600;
		font-size: var(--fs-sm);
		white-space: nowrap;
	}
	.pill:hover {
		background: var(--elev1);
	}
	.pill.on {
		background: var(--text-hi);
		border-color: var(--text-hi);
		color: var(--bg);
	}
	.pill.danger {
		color: var(--err);
		border-color: color-mix(in srgb, var(--err) 45%, transparent);
	}
	.sep {
		width: 1px;
		height: 24px;
		margin: 0 4px;
		background: var(--line);
	}
	.list {
		list-style: none;
		margin: 0 -12px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.empty {
		padding: 32px 0;
		color: var(--text-lo);
	}
	@media (max-width: 699px) {
		.acts {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
			margin: 0 -16px 12px;
			padding: 0 16px;
		}
	}
</style>
