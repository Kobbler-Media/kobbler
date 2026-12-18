<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { goto, invalidateAll } from '$app/navigation';
	import { Modal, ManageCard, StatusPill, Confirm, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode, TvEpisodeFile, TvSeason } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import { eventLabel, sortedEvents } from './sports.js';

	let {
		event: e,
		files,
		season,
		onreleases
	}: {
		event: TvEpisode;
		files: TvEpisodeFile[];
		season: TvSeason;
		onreleases: () => void;
	} = $props();

	let busy = $state('');
	let deleting = $state<TvEpisodeFile | null>(null);
	let replacing = $state<TvEpisodeFile | null>(null);
	let moving = $state<TvEpisodeFile | null>(null);
	let target = $state('');
	let title = $state('');
	let description = $state('');
	let airDate = $state('');
	let runtime = $state<number | null>(null);

	$effect(() => {
		void e.id;
		title = e.title ?? '';
		description = e.description ?? '';
		airDate = e.air_date?.slice(0, 10) ?? '';
		runtime = e.runtime;
	});

	const pill = $derived(statusPill(e.is_in_library, e.want_status));
	const wanted = $derived(isActivelyWanted(e.want_status));
	const siblings = $derived(sortedEvents(season.episodes).filter((x) => x.id !== e.id));

	async function act(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (err) {
			toasts.error('That did not work', err);
		} finally {
			busy = '';
		}
	}
</script>

<div class="grid">
	<ManageCard title="Acquisition">
		<div>
			{#if pill}<StatusPill {...pill} />{:else}<span class="muted">Not wanted</span>{/if}
		</div>
		<div class="btns">
			{#if !e.is_in_library}
				{#if wanted}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() => act('want', () => api.unwantSportsEvent(e.id), 'Removed from Wanted')}
					>
						Remove from Wanted
					</button>
				{:else}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() => act('want', () => api.wantSportsEvent(e.id), 'Added to Wanted')}
					>
						Add to Wanted
					</button>
				{/if}
			{/if}
			<button class="btn btn-quiet btn-sm" onclick={onreleases}>Search releases</button>
			{#if e.want_status === 'downloading' || e.want_status === 'ingesting'}
				<button
					class="btn btn-quiet btn-sm"
					disabled={!!busy}
					onclick={() =>
						act(
							'reject',
							async () => {
								await api.rejectDownload('tv_episode', e.id);
								onreleases();
							},
							'Download rejected'
						)}
				>
					Reject this download and search again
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
						<div class="path" title={f.file_path}>{f.file_path}</div>
						<div class="muted small">
							{joinMeta(
								f.quality,
								f.format?.toUpperCase(),
								formatBytes(f.file_size),
								f.available ? null : 'missing on disk'
							)}
						</div>
						<div class="btns">
							{#if siblings.length}<button
									class="btn btn-quiet btn-sm"
									onclick={() => {
										moving = f;
										target = siblings[0].id;
									}}
								>
									Move to another event
								</button>{/if}
							{#if auth.isAdmin}
								<button class="btn btn-quiet btn-sm" onclick={() => (replacing = f)}>
									Replace
								</button>
								<button class="btn btn-quiet btn-sm danger" onclick={() => (deleting = f)}>
									Delete
								</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</ManageCard>

	<ManageCard title="Details">
		<label class="col">
			<span class="muted small">Name</span><input class="input" bind:value={title} />
		</label>
		<div class="pair">
			<label class="col">
				<span class="muted small">Date</span><input
					class="input"
					type="date"
					bind:value={airDate}
				/>
			</label>
			<label class="col">
				<span class="muted small">Minutes</span><input
					class="input"
					type="number"
					min="0"
					bind:value={runtime}
				/>
			</label>
		</div>
		<label class="col">
			<span class="muted small">Description</span><textarea
				class="input"
				rows="3"
				bind:value={description}></textarea>
		</label>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act(
						'details',
						() =>
							api.updateSportsEvent(e.id, {
								title: title.trim() || null,
								description: description.trim() || null,
								air_date: airDate || null,
								runtime
							}),
						'Event saved'
					)}
			>
				Save event
			</button>
		</div>
	</ManageCard>
</div>

{#if moving}
	{@const f = moving}
	<Modal title="Move this file" onClose={() => (moving = null)} width="460px">
		<label class="col">
			<span class="muted small">Move it to the event it really belongs to</span>
			<select class="select" bind:value={target}>
				{#each siblings as s (s.id)}<option value={s.id}>{eventLabel(s)}</option>{/each}
			</select>
		</label>
		{#snippet footer()}
			<button class="btn btn-quiet" onclick={() => (moving = null)}>Cancel</button>
			<button
				class="btn btn-primary"
				disabled={busy === 'move'}
				onclick={async () => {
					busy = 'move';
					try {
						await api.moveSportsEventFile(e.id, f.id, target);
						moving = null;
						toasts.show('File moved');
						await goto(route('/sports/events/[id]', { id: target }));
					} catch (err) {
						toasts.error('Could not move that file', err);
					} finally {
						busy = '';
					}
				}}
			>
				Move file
			</button>
		{/snippet}
	</Modal>
{/if}
{#if replacing}
	{@const f = replacing}
	<Confirm
		title="Replace this file?"
		message="The current file is deleted and a search for a better copy starts."
		confirmLabel="Replace file"
		onCancel={() => (replacing = null)}
		onConfirm={async () => {
			await api.replaceFile('tv_episode', e.id, f.id);
			replacing = null;
			toasts.show('Looking for a replacement');
			await invalidateAll();
		}}
	/>
{/if}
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

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 16px;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1;
	}
	.pair {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-sm);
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
		gap: 4px;
	}
	.path {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		direction: rtl;
		text-align: left;
	}
	.danger {
		color: var(--err);
	}
</style>
