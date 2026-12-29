<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { Movie, MovieFile, TracksResponse } from '#lib/api/types.js';
	import FileCopy from '#lib/media/FileCopy.svelte';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import { StatusPill, Confirm, toasts, ManageCard } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import DownloadSettings from '#lib/media/DownloadSettings.svelte';
	import RejectDownload from '#lib/media/RejectDownload.svelte';
	import ReplaceFile from '#lib/media/ReplaceFile.svelte';
	import SubtitleDialog from '#lib/media/SubtitleDialog.svelte';
	import SubtitleTracks from '#lib/media/SubtitleTracks.svelte';
	import MoveToTitle from '#lib/library/MoveToTitle.svelte';
	import MovieMatchDialog from './MovieMatchDialog.svelte';
	import TitleEditor from '#lib/library/editor/TitleEditor.svelte';
	import { movieAdapter } from '#lib/library/editor/videoAdapter.js';

	let {
		movie,
		files,
		tracks
	}: { movie: Movie; files: MovieFile[]; tracks: Promise<TracksResponse | null> } = $props();

	let releases = $state(false);
	let dialog = $state<'' | 'edit' | 'match' | 'cast' | 'compare'>('');
	let moving = $state<MovieFile | null>(null);
	const hasTmdb = $derived(typeof movie.identifiers?.tmdb_id === 'string');
	let deleting = $state<MovieFile | null>(null);
	let replacing = $state<MovieFile | null>(null);
	let rejecting = $state(false);
	let subs = $state(false);
	let busy = $state('');
	const pill = $derived(statusPill(movie.is_in_library, movie.want_status));
	const wanted = $derived(isActivelyWanted(movie.want_status));

	async function act(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}

	const kids = $derived(
		movie.kids_override === true ? 'allow' : movie.kids_override === false ? 'block' : 'auto'
	);
	function setKids(v: string) {
		const value = v === 'allow' ? true : v === 'block' ? false : null;
		void act(
			'kids',
			() => api.updateMovie(movie.id, { kids_override: value }),
			'Kids access updated'
		);
	}
</script>

<div class="grid">
	<ManageCard title="Acquisition">
		<div class="row">
			{#if pill}<StatusPill {...pill} />{:else}<span class="muted">Not wanted</span>{/if}
		</div>
		<div class="btns">
			{#if !movie.is_in_library}
				{#if wanted}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() => act('want', () => api.unwantMovie(movie.id), 'Removed from Wanted')}
					>
						Remove from Wanted
					</button>
				{:else}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() => act('want', () => api.wantMovie(movie.id), 'Added to Wanted')}
					>
						Add to Wanted
					</button>
				{/if}
			{/if}
			<button class="btn btn-quiet btn-sm" onclick={() => (releases = true)}>
				Search releases
			</button>
			{#if files.length}
				<button class="btn btn-quiet btn-sm" disabled={!!busy} onclick={() => (rejecting = true)}>
					Reject this download…
				</button>
			{/if}
		</div>
	</ManageCard>

	<ManageCard title="Files">
		{#if files.length === 0}
			<p class="muted">No files on disk.</p>
		{:else}
			<ul class="files">
				{#each files as f (f.id)}
					<li>
						<FileCopy file={f} />
						<span class="btns">
							<button class="btn btn-quiet btn-sm" onclick={() => (moving = f)}>Move…</button>
							{#if auth.isAdmin}
								<button class="btn btn-quiet btn-sm" onclick={() => (replacing = f)}>
									Replace…
								</button>
								<button class="btn btn-quiet btn-sm danger-text" onclick={() => (deleting = f)}>
									Delete…
								</button>
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</ManageCard>

	<DownloadSettings kind="movie" title={movie} save={(c) => api.updateMovie(movie.id, c)} />

	<ManageCard title="Analysis">
		<p class="muted small">
			Re-reads tracks, chapters, loudness and intro/credits markers from the file.
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !files.length}
				onclick={() => act('analyze', () => api.runMediaAnalyzeMovie(movie.id), 'Analysis queued')}
			>
				Analyze
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !files.length}
				onclick={() =>
					act('analyze', () => api.runMediaAnalyzeMovie(movie.id, true), 'Full re-analysis queued')}
			>
				Re-analyze from scratch
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Details and match">
		<p class="muted small">
			Fix the title, artwork and credits by hand, or point the movie at a different metadata entry.
		</p>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (dialog = 'edit')}>Edit details…</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (dialog = 'cast')}>Cast and crew…</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (dialog = 'match')}>Fix match…</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !hasTmdb}
				title={hasTmdb ? undefined : 'This movie is not matched yet'}
				onclick={() =>
					act('refresh', () => api.refreshMovieMetadata(movie.id), 'Details refreshed')}
			>
				Refresh details
			</button>
		</div>
	</ManageCard>

	{#if files.length}
		<ManageCard title="Subtitles">
			{#await tracks then t}<SubtitleTracks tracks={t} />{/await}
			<div class="btns">
				<button class="btn btn-quiet btn-sm" onclick={() => (subs = true)}>Find subtitles…</button>
			</div>
		</ManageCard>
	{/if}

	{#if auth.isAdmin}
		<ManageCard title="Kids profiles">
			<label class="row">
				<span class="muted small">Who can see this on a kids profile</span>
				<select
					class="select"
					value={kids}
					onchange={(e) => setKids(e.currentTarget.value)}
					disabled={busy === 'kids'}
				>
					<option value="auto">
						Follow the rating{movie.content_rating ? ` (${movie.content_rating})` : ''}
					</option>
					<option value="allow">Always allow</option>
					<option value="block">Always hide</option>
				</select>
			</label>
			{#if movie.kids_allowed !== undefined}<p class="muted small">
					{movie.kids_allowed ? 'Shown on kids profiles' : 'Hidden from kids profiles'}
				</p>{/if}
		</ManageCard>
	{/if}
</div>

{#if releases}
	<ReleaseDialog
		entityTitle={movie.title + (movie.year ? ` (${movie.year})` : '')}
		scopeLabel="movie"
		searchFn={(q, scope) => api.searchMovieReleases(movie.id, q, scope)}
		smartSearchFn={() => api.searchMovieReleases(movie.id)}
		queueFn={async (r, source) => {
			await api.queueMovieRelease(movie.id, r, source);
			await invalidateAll();
		}}
		wantFn={movie.is_in_library || wanted
			? undefined
			: async () => {
					await api.wantMovie(movie.id);
					await invalidateAll();
				}}
		onClose={() => (releases = false)}
	/>
{/if}

{#if dialog === 'match'}
	<MovieMatchDialog {movie} onClose={() => (dialog = '')} onCompare={() => (dialog = 'compare')} />
{:else if dialog}
	<TitleEditor
		adapter={movieAdapter(movie)}
		start={dialog === 'cast' ? 'people' : dialog === 'compare' ? 'sources' : 'details'}
		onClose={() => (dialog = '')}
	/>
{/if}

{#if moving}
	{const f = $derived(moving)}
	<MoveToTitle
		title="Move this file to another movie"
		hint="Use this when a file was matched to the wrong movie."
		find={async (q) =>
			(await api.getMovies({ search: q, limit: 20 })).items
				.filter((x) => x.id !== movie.id)
				.map((x) => ({ id: x.id, title: x.title, detail: x.year ? String(x.year) : null }))}
		move={async (t) => {
			await api.moveMovieFile(movie.id, f.id, t.id);
			toasts.show(`File moved to ${t.title}`);
			await invalidateAll();
		}}
		onClose={() => (moving = null)}
	/>
{/if}

{#if deleting}
	{const f = $derived(deleting)}
	<Confirm
		title="Delete this file?"
		message={`${f.file_path} will be deleted from disk. This can't be undone.`}
		onCancel={() => (deleting = null)}
		onConfirm={async () => {
			await api.deleteMovieFile(movie.id, f.id);
			deleting = null;
			toasts.show('File deleted');
			await invalidateAll();
		}}
	/>
{/if}

{#if replacing}
	<ReplaceFile
		mediaType="movie"
		entityId={movie.id}
		fileId={replacing.id}
		onClose={() => (replacing = null)}
	/>
{/if}

{#if rejecting}
	<RejectDownload
		mediaType="movie"
		entityId={movie.id}
		onClose={() => (rejecting = false)}
		onRejected={() => (releases = true)}
	/>
{/if}

{#if subs}
	<SubtitleDialog kind="movie" id={movie.id} {files} onClose={() => (subs = false)} />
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
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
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
		gap: 10px;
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
	.danger-text {
		color: var(--err);
	}
	.select {
		width: auto;
	}
</style>
