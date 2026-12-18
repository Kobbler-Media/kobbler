<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { goto, invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type {
		TracksResponse,
		TvEpisode,
		TvEpisodeFile,
		TvSeason,
		TvShow
	} from '#lib/api/types.js';
	import { ManageCard, Confirm, StatusPill, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { route } from '#lib/shell/link.js';
	import SubtitleTracks from '#lib/media/SubtitleTracks.svelte';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import EpisodeDialog from './EpisodeDialog.svelte';
	import MoveFileDialog from './MoveFileDialog.svelte';
	import SubtitleDialog from './SubtitleDialog.svelte';
	import ArtUpload from '#lib/ui/ArtUpload.svelte';
	import { episodeCode } from './episodes.js';
	import { releaseQuery } from './files.js';
	import FileCopy from '#lib/media/FileCopy.svelte';
	import { act } from './act.js';

	let {
		episode: e,
		season,
		show,
		files,
		tracks
	}: {
		episode: TvEpisode;
		season: TvSeason;
		show: TvShow;
		files: TvEpisodeFile[];
		tracks: TracksResponse | null;
	} = $props();

	let busy = $state('');
	let releases = $state(false);
	let editing = $state(false);
	let subs = $state(false);
	let moving = $state<TvEpisodeFile | null>(null);
	let deleting = $state<TvEpisodeFile | null>(null);
	let replacing = $state<TvEpisodeFile | null>(null);
	let confirmReject = $state(false);
	let confirmDelete = $state(false);

	const code = $derived(episodeCode(season, e));
	const pill = $derived(statusPill(e.is_in_library, e.want_status));
	const wanted = $derived(isActivelyWanted(e.want_status));
	const playHref = $derived(route('/play/[kind]/[id]', { kind: 'episode', id: e.id }));

	async function run<T>(key: string, fn: () => Promise<T>, done: string, failed: string) {
		busy = key;
		await act(fn, done, failed);
		busy = '';
	}
</script>

<div class="grid">
	<ManageCard title="Acquisition">
		<div class="row">
			{#if pill}<StatusPill {...pill} />{:else}<span class="muted">Not wanted</span>{/if}
		</div>
		<div class="btns">
			{#if !e.is_in_library}
				{#if wanted}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() =>
							run(
								'want',
								() => api.unwantEpisode(e.id),
								'Removed from Wanted',
								'Could not update Wanted'
							)}
					>
						Remove from Wanted
					</button>
				{:else}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() =>
							run(
								'want',
								() => api.wantEpisode(e.id),
								'Added to Wanted',
								'Could not update Wanted'
							)}
					>
						Add to Wanted
					</button>
				{/if}
			{/if}
			<button class="btn btn-quiet btn-sm" onclick={() => (releases = true)}>
				Search releases
			</button>
			{#if files.length}<button
					class="btn btn-quiet btn-sm"
					disabled={!!busy}
					onclick={() => (confirmReject = true)}
				>
					Reject this download…
				</button>{/if}
		</div>
	</ManageCard>

	<ManageCard title="Files">
		{#if files.length === 0}
			<p class="muted">No file on disk.</p>
		{:else}
			<ul class="files">
				{#each files as f (f.id)}
					<li>
						<FileCopy file={f} />
						<div class="btns">
							{#if f.available}<a class="btn btn-quiet btn-sm" href={playHref + `?file=${f.id}`}>
									Play
								</a>{/if}
							<button class="btn btn-quiet btn-sm" onclick={() => (moving = f)}>Move…</button>
							{#if auth.isAdmin}
								<button class="btn btn-quiet btn-sm" onclick={() => (replacing = f)}>
									Replace…
								</button>
								<button class="btn btn-quiet btn-sm danger-text" onclick={() => (deleting = f)}>
									Delete…
								</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</ManageCard>

	{#if files.length}
		<ManageCard title="Subtitles">
			<SubtitleTracks {tracks} />
			<div class="btns">
				<button class="btn btn-quiet btn-sm" onclick={() => (subs = true)}>Find subtitles…</button>
			</div>
		</ManageCard>
	{/if}

	<ManageCard title="Details">
		<div class="still">
			<ArtUpload
				label="Still"
				current={e.still_url}
				ratio="16 / 9"
				upload={(f) => api.uploadEpisodeStill(e.id, f)}
			/>
		</div>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (editing = true)}>Edit episode…</button>
		</div>
	</ManageCard>

	{#if auth.isAdmin}
		<ManageCard title="Remove">
			<p class="muted small">Removes {code} from the season, with its file.</p>
			<div class="btns">
				<button class="btn btn-quiet btn-sm danger-text" onclick={() => (confirmDelete = true)}>
					Delete episode…
				</button>
			</div>
		</ManageCard>
	{/if}
</div>

{#if releases}
	<ReleaseDialog
		entityTitle={releaseQuery(show.title, season.season_identifier, e.episode_identifier)}
		scopeLabel="TV"
		searchFn={(q, scope) => api.searchEpisodeReleases(e.id, q, scope)}
		smartSearchFn={() => api.searchEpisodeReleases(e.id)}
		queueFn={async (r, source) => {
			await api.queueEpisodeRelease(e.id, r as unknown as Record<string, unknown>, source);
			await invalidateAll();
		}}
		wantFn={e.is_in_library || wanted
			? undefined
			: async () => {
					await api.wantEpisode(e.id);
					await invalidateAll();
				}}
		onClose={() => (releases = false)}
	/>
{/if}
{#if editing}<EpisodeDialog
		seasonId={season.id}
		episode={e}
		onClose={() => (editing = false)}
	/>{/if}
{#if subs}<SubtitleDialog episodeId={e.id} {files} onClose={() => (subs = false)} />{/if}
{#if moving}<MoveFileDialog
		episode={e}
		file={moving}
		{season}
		onClose={() => (moving = null)}
	/>{/if}
{#if deleting}
	{@const f = deleting}
	<Confirm
		title="Delete this file?"
		message={`${f.file_path} will be deleted from disk. This can't be undone.`}
		onCancel={() => (deleting = null)}
		onConfirm={async () => {
			await api.deleteEpisodeFile(e.id, f.id);
			deleting = null;
			toasts.show('File deleted');
			await invalidateAll();
		}}
	/>
{/if}
{#if replacing}
	{@const f = replacing}
	<Confirm
		title="Replace this file?"
		message="The file is deleted, this release is remembered as bad, and kobbler searches for a different one."
		confirmLabel="Replace file"
		onCancel={() => (replacing = null)}
		onConfirm={async () => {
			await api.replaceFile('tv_episode', e.id, f.id);
			replacing = null;
			toasts.show('File removed. Searching for a replacement.');
			await invalidateAll();
		}}
	/>
{/if}
{#if confirmReject}
	<Confirm
		title="Reject this download?"
		message="The release is remembered as bad so it isn't grabbed again. Then pick another release."
		confirmLabel="Reject"
		danger={false}
		onCancel={() => (confirmReject = false)}
		onConfirm={async () => {
			await api.rejectDownload('tv_episode', e.id);
			confirmReject = false;
			toasts.show('Download rejected');
			releases = true;
			await invalidateAll();
		}}
	/>
{/if}
{#if confirmDelete}
	<Confirm
		title="Delete {code}?"
		message="The episode and its file are removed from the library. This can't be undone."
		confirmLabel="Delete episode"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteEpisode(e.id);
			toasts.show(`Deleted ${code}`);
			await goto(route('/tv/seasons/[id]', { id: season.id }));
		}}
	/>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 16px;
		align-items: start;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.files {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.files li {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.still {
		max-width: 280px;
		margin-bottom: 8px;
	}
	.danger-text {
		color: var(--err);
	}
</style>
