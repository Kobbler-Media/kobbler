<script lang="ts">
	import { untrack } from 'svelte';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import BookmarkX from '@lucide/svelte/icons/bookmark-x';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import FileX from '@lucide/svelte/icons/file-x';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { BulkEpisodeAction, TvEpisode, TvSeason } from '#lib/api/types.js';
	import { Confirm, BulkBar, toasts } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { canStream } from '#lib/library/streaming.js';
	import { toggleSelection } from '#lib/library/selection.js';
	import EpisodeGrid from './EpisodeGrid.svelte';
	import EpisodeRow from './EpisodeRow.svelte';
	import SeasonPicker from './SeasonPicker.svelte';
	import { EpisodeEdits, type EpisodePatch } from './episodeEdits.svelte.js';
	import { libraryEpisode } from './episodeView.js';
	import { unwantMessage } from './episodes.js';
	import type { ShowKind } from './kind.js';
	import {
		bulkDone,
		deleteConfirm,
		plural,
		selectionText,
		tally,
		wantFirst
	} from './episodeBulk.js';
	import { act } from './act.js';

	let {
		kind,
		seasons,
		showTitle,
		fallbackArt,
		seasonId,
		onseason
	}: {
		kind: ShowKind;
		seasons: TvSeason[];
		showTitle: string;
		fallbackArt?: string | null;
		seasonId?: string;
		onseason?: (s: TvSeason) => void;
	} = $props();

	const edits = new EpisodeEdits();
	$effect(() => {
		void seasons;
		untrack(() => edits.reloaded());
	});

	const ordered = $derived(kind.seasons(seasons));
	const season = $derived(ordered.find((s) => s.id === seasonId) ?? ordered[0]);
	const groups = $derived(
		season
			? kind.groups(season).map((g) => ({ ...g, episodes: g.episodes.map((e) => edits.apply(e)) }))
			: []
	);
	const episodes = $derived(groups.flatMap((g) => g.episodes));
	const where = $derived(season ? kind.seasonLabel(season) : '');
	const all = $derived(tally(episodes));
	const options = $derived(ordered.map((s) => ({ id: s.id, label: kind.seasonLabel(s) })));

	let picked = $state<ReadonlySet<string>>(new Set<string>());
	let anchor = $state<string | null>(null);
	let busy = $state(false);
	/** A destructive action waiting for its confirm, over the selection or the whole season. */
	let pending = $state<{ action: 'delete_files' | 'delete_episodes'; ids: string[] } | null>(null);

	const chosen = $derived(episodes.filter((e) => picked.has(e.id)));
	const sel = $derived(tally(chosen));
	const selText = $derived(selectionText(sel, where, kind.episode));
	const pendingText = $derived(
		pending
			? deleteConfirm(
					pending.action,
					tally(episodes.filter((e) => pending!.ids.includes(e.id))),
					where,
					showTitle,
					kind
				)
			: null
	);

	// A different season (or show) is a different list: drop the selection. Only the id is
	// tracked, so a reload of the same season after a write keeps the selection alone.
	const currentId = $derived(season?.id);
	$effect(() => {
		void currentId;
		clear();
	});

	const ids = (eps: TvEpisode[]) => eps.map((e) => e.id);

	function clear() {
		picked = new Set();
		anchor = null;
	}

	function toggle(id: string, shift: boolean) {
		picked = toggleSelection(picked, ids(episodes), id, anchor, shift);
		anchor = id;
	}

	async function run(action: BulkEpisodeAction, on: string[]) {
		if (!on.length || busy) return;
		busy = true;
		try {
			const r = await api.bulkEpisodeAction(on, action);
			toasts.show(bulkDone(action, r, kind.episode));
			clear();
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = false;
		}
	}

	// The hero's Play follows what you've watched, so reload quietly once the taps settle.
	let settle: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(settle));

	async function change(
		e: TvEpisode,
		patch: EpisodePatch,
		save: () => Promise<unknown>,
		failed: string
	) {
		clearTimeout(settle);
		try {
			await edits.write(e.id, patch, save);
			clearTimeout(settle);
			settle = setTimeout(() => void invalidateAll(), 800);
		} catch (err) {
			toasts.error(`${failed} ${kind.ref(season, e)}`, err);
		}
	}

	const setWatched = (e: TvEpisode, v: boolean) =>
		change(
			e,
			v ? { watched: true } : { watched: false, watch_position_seconds: 0 },
			() =>
				api.updateEpisodeWatchState(e.id, {
					watched: v,
					watched_at: v ? new Date().toISOString() : null,
					position_seconds: v ? null : 0
				}),
			v ? 'Could not mark as watched:' : 'Could not mark as unwatched:'
		);

	const setWanted = (e: TvEpisode, v: boolean) =>
		change(
			e,
			{ want_status: v ? 'wanted' : 'none' },
			() => (v ? api.wantEpisode(e.id) : api.unwantEpisode(e.id)),
			v ? 'Could not want' : 'Could not stop looking for'
		);

	const seasonWatched = (v: boolean) =>
		act(
			() => api.bulkUpdateSeasonWatchState(season.id, v),
			(r) => `Marked ${plural(r.updated_count, kind.episode)} ${v ? 'watched' : 'unwatched'}`,
			'Could not update watched state'
		);
</script>

{#snippet seasonMenu()}
	<div class="menu-label">
		{joinMeta(
			kind.seasonSubtitle(season),
			plural(all.count, kind.episode),
			all.onDisk && all.onDisk < all.count ? `${all.onDisk} in your library` : null,
			formatBytes(all.bytes)
		)}
	</div>
	{#if all.watched < all.count}
		<button role="menuitem" onclick={() => seasonWatched(true)}>
			<Eye size={18} /> Mark season watched
		</button>
	{/if}
	{#if all.watched}
		<button role="menuitem" onclick={() => seasonWatched(false)}>
			<EyeOff size={18} /> Mark season unwatched
		</button>
	{/if}
	{#if all.count}
		<button role="menuitem" onclick={() => (picked = new Set(ids(episodes)))}>
			<ListChecks size={18} /> Select all {kind.episode}s
		</button>
	{/if}
	{#if auth.canManage}
		<hr />
		{#if all.missing}
			<button
				role="menuitem"
				onclick={() =>
					act(
						() => api.wantSeason(season.id),
						`Wanted the missing ${kind.episode}s of ${where}`,
						'Could not want this season'
					)}
			>
				<Bookmark size={18} /> Want missing {kind.episode}s<span class="hint">{all.missing}</span>
			</button>
		{/if}
		{#if all.wanted}
			<button
				role="menuitem"
				onclick={() =>
					act(
						() => api.unwantSeason(season.id),
						(r) => unwantMessage(r, 'season', kind.episode),
						'Could not unwant this season'
					)}
			>
				<BookmarkX size={18} /> Stop looking for {kind.episode}s<span class="hint">
					{all.wanted}
				</span>
			</button>
		{/if}
		<a role="menuitem" href={kind.seasonHref(season.id, { tab: 'manage' })}>
			<FolderCog size={18} /> Manage season
		</a>
		{#if auth.isAdmin && all.count}
			<hr />
			{#if all.onDisk}
				<button
					role="menuitem"
					class="danger"
					onclick={() =>
						(pending = {
							action: 'delete_files',
							ids: ids(episodes.filter((e) => e.is_in_library))
						})}
				>
					<FileX size={18} /> Delete files…
				</button>
			{/if}
			<button
				role="menuitem"
				class="danger"
				onclick={() => (pending = { action: 'delete_episodes', ids: ids(episodes) })}
			>
				<Trash2 size={18} /> Delete {kind.episode}s…
			</button>
		{/if}
	{/if}
{/snippet}

{#if !season}
	<p class="empty">No seasons yet.</p>
{:else}
	<SeasonPicker
		seasons={options}
		value={season.id}
		onpick={(id) => {
			const s = ordered.find((x) => x.id === id);
			if (s) onseason?.(s);
		}}
		menu={seasonMenu}
	/>

	{#if episodes.length === 0}
		<p class="empty">No {kind.episode}s in this season yet.</p>
	{:else}
		{#each groups as g, i (i)}
			{#if g.label}<h2>{g.label}</h2>{/if}
			<EpisodeGrid>
				{#each g.episodes as e (e.id)}
					<EpisodeRow
						episode={libraryEpisode(kind, season, e, { streaming: canStream(), fallbackArt })}
						selecting={picked.size > 0}
						selected={picked.has(e.id)}
						onselect={(shift) => toggle(e.id, shift)}
						onwatched={(v) => setWatched(e, v)}
						onwant={auth.canManage ? (v) => setWanted(e, v) : undefined}
					/>
				{/each}
			</EpisodeGrid>
		{/each}
	{/if}

	{#if picked.size}
		<BulkBar
			label="Selected {kind.episode}s"
			count={selText.count}
			detail={selText.detail}
			onSelectAll={picked.size < episodes.length
				? () => (picked = new Set(ids(episodes)))
				: undefined}
			selectAll="Select all {episodes.length}"
			onClear={clear}
		>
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
					class="btn {wantFirst(sel) && auth.canManage ? 'btn-quiet' : 'btn-primary'}"
					disabled={busy || sel.watched === sel.count}
					onclick={() => run('mark_watched', ids(chosen))}
				>
					Mark watched
				</button>
			{/snippet}
			{#snippet more()}
				<button
					role="menuitem"
					disabled={busy || !sel.watched}
					onclick={() => run('mark_unwatched', ids(chosen))}
				>
					Mark unwatched<span class="hint">
						{sel.watched ? `${sel.watched} marked watched now` : 'None are marked watched'}
					</span>
				</button>
				{#if auth.canManage}
					<button
						role="menuitem"
						disabled={busy || !sel.wanted}
						onclick={() => run('unwant', ids(chosen))}
					>
						Stop looking<span class="hint">
							{sel.wanted ? `${plural(sel.wanted, kind.episode)} wanted now` : 'None are wanted'}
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
								? `${plural(sel.onDisk, 'file')}, frees ${formatBytes(sel.bytes)}`
								: 'No files on disk in this selection'}
						</span>
					</button>
					<button
						role="menuitem"
						class="danger"
						disabled={busy}
						onclick={() => (pending = { action: 'delete_episodes', ids: ids(chosen) })}
					>
						Delete {kind.episode}s…<span class="hint">
							Remove {plural(sel.count, kind.episode)} from the {kind.show}
						</span>
					</button>
				{/if}
			{/snippet}
		</BulkBar>
	{/if}
{/if}

{#if pending && pendingText}
	{const p = $derived(pending)}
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
	h2 {
		margin: 28px 0 8px;
		font-size: var(--fs-lg);
	}
	.empty {
		padding: 32px 0;
		color: var(--text-lo);
	}
</style>
