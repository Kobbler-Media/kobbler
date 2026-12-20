<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { goto, invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvSeason, TvShow } from '#lib/api/types.js';
	import { ManageCard, Confirm, toasts } from '@koblibs/ui';
	import SeasonDialog from './SeasonDialog.svelte';
	import EpisodeDialog from './EpisodeDialog.svelte';
	import ArtUpload from '#lib/ui/ArtUpload.svelte';
	import { seasonCounts, unwantMessage } from './episodes.js';
	import { seasonAutoWant, type ShowKind } from './kind.js';
	import { act } from './act.js';

	let { season, show, kind }: { season: TvSeason; show: TvShow; kind: ShowKind } = $props();

	let busy = $state('');
	let editing = $state(false);
	let adding = $state(false);
	let confirmUnwant = $state(false);
	let confirmDelete = $state(false);
	const counts = $derived(seasonCounts(season));
	const label = $derived(kind.seasonLabel(season));

	async function run<T>(
		key: string,
		fn: () => Promise<T>,
		done: string | ((r: T) => string),
		failed: string
	) {
		busy = key;
		await act(fn, done, failed);
		busy = '';
	}
</script>

<div class="grid">
	<ManageCard title="Wanted {kind.episode}s">
		<label class="row">
			<span>Auto-want</span>
			<select
				class="select narrow"
				value={season.auto_want_mode || 'inherit'}
				disabled={!!busy}
				onchange={(e) =>
					run(
						'aw',
						() => api.setSeasonAutoWant(season.id, e.currentTarget.value),
						'Auto-want updated',
						'Could not update auto-want'
					)}
			>
				{#each seasonAutoWant(kind) as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
			</select>
		</label>
		<p class="muted small">
			{counts.total === 0
				? `No ${kind.episode}s yet.`
				: counts.onDisk === counts.total
					? `Every ${kind.episode} is in your library.`
					: `${counts.total - counts.onDisk} of ${counts.total} ${kind.episode}s are not in your library.`}
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || counts.onDisk === counts.total}
				onclick={() =>
					run(
						'want',
						() => api.wantSeason(season.id),
						`Wanted missing ${kind.episode}s of ${label}`,
						'Could not want this season'
					)}
			>
				Want missing {kind.episode}s
			</button>
			<button class="btn btn-quiet btn-sm" disabled={!!busy} onclick={() => (confirmUnwant = true)}>
				Remove from Wanted…
			</button>
		</div>
	</ManageCard>

	<ManageCard title="{kind.episode === 'event' ? 'Events' : 'Episodes'} and details">
		<p class="muted small">
			Add an {kind.episode} the metadata source doesn't list, or correct this season's details.
		</p>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (adding = true)}>
				Add an {kind.episode}
			</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (editing = true)}>Edit season…</button>
		</div>
	</ManageCard>

	<ManageCard title="Poster">
		<div class="poster">
			<ArtUpload
				label="Poster"
				current={season.poster_url ?? show.poster_url}
				ratio="2 / 3"
				upload={(f) => api.uploadSeasonPoster(season.id, f)}
			/>
		</div>
	</ManageCard>

	<ManageCard title="Analysis">
		<p class="muted small">
			Re-reads tracks, chapters, loudness and intro and credits markers from this season's files.
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !counts.onDisk}
				onclick={() =>
					run(
						'an',
						() => api.runMediaAnalyzeSeason(season.id),
						(r) =>
							r.enqueued
								? `Analysing ${r.enqueued} file${r.enqueued === 1 ? '' : 's'}`
								: 'No files to analyse',
						'Could not start analysis'
					)}
			>
				Analyse
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !counts.onDisk}
				onclick={() =>
					run(
						'an',
						() => api.runMediaAnalyzeSeason(season.id, true),
						(r) =>
							r.enqueued
								? `Re-analysing ${r.enqueued} file${r.enqueued === 1 ? '' : 's'} from scratch`
								: 'No files to analyse',
						'Could not start analysis'
					)}
			>
				Re-analyse from scratch
			</button>
		</div>
	</ManageCard>

	{#if auth.isAdmin}
		<ManageCard title="Remove">
			<p class="muted small">Deletes the season, its {kind.episode}s and their files from disk.</p>
			<div class="btns">
				<button class="btn btn-quiet btn-sm danger-text" onclick={() => (confirmDelete = true)}>
					Delete {label}…
				</button>
			</div>
		</ManageCard>
	{/if}
</div>

{#if editing}<SeasonDialog
		{kind}
		showId={show.id}
		{season}
		onClose={() => (editing = false)}
	/>{/if}
{#if adding}<EpisodeDialog
		{kind}
		seasonId={season.id}
		siblings={season.episodes}
		onClose={() => (adding = false)}
	/>{/if}
{#if confirmUnwant}
	<Confirm
		title="Remove {label} from Wanted?"
		message="Its {kind.episode}s stop being searched for. What is already in your library is not touched."
		confirmLabel="Remove from Wanted"
		onCancel={() => (confirmUnwant = false)}
		onConfirm={async () => {
			const r = await api.unwantSeason(season.id);
			confirmUnwant = false;
			toasts.show(unwantMessage(r, 'season', kind.episode));
			await invalidateAll();
		}}
	/>
{/if}
{#if confirmDelete}
	<Confirm
		title="Delete {label} of {show.title}?"
		message="The season, its {counts.total} {kind.episode}s and their files are removed. This can't be undone."
		confirmLabel="Delete season"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteSeason(season.id);
			toasts.show(`Deleted ${label}`);
			await goto(kind.showHref(show.id));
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
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
	}
	.narrow {
		width: auto;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.poster {
		max-width: 180px;
	}
	.danger-text {
		color: var(--err);
	}
</style>
