<script lang="ts">
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { SubtitleSearchResult, TvEpisodeFile } from '#lib/api/types.js';
	import { joinMeta } from '#lib/media/format.js';
	import { list } from '#lib/media/fields.js';

	let {
		episodeId,
		files,
		onClose
	}: { episodeId: string; files: TvEpisodeFile[]; onClose: () => void } = $props();

	let langs = $state('en');
	let forcedOnly = $state(false);
	let fileId = $state('');
	let results = $state<SubtitleSearchResult[]>([]);
	let busy = $state(false);
	let searched = $state(false);
	let error = $state('');
	let getting = $state('');

	$effect(() => {
		if (!fileId && files[0]) fileId = files[0].id;
	});

	async function search(e?: SubmitEvent) {
		e?.preventDefault();
		busy = true;
		error = '';
		try {
			results = await api.searchEpisodeSubtitles(episodeId, {
				languages: list(langs),
				forced_only: forcedOnly
			});
		} catch (err) {
			results = [];
			error = errorText(err, 'Search failed');
		} finally {
			busy = false;
			searched = true;
		}
	}

	async function get(r: SubtitleSearchResult) {
		getting = r.provider + r.id;
		try {
			await api.downloadSubtitle({
				provider: r.provider,
				subtitle_id: r.id,
				episode_file_id: fileId,
				language: r.language,
				is_forced: r.is_forced,
				is_hearing_impaired: r.is_hearing_impaired
			});
			toasts.show(`Added ${r.language} subtitles`);
			await invalidateAll();
		} catch (err) {
			toasts.error('Could not download those subtitles', err);
		} finally {
			getting = '';
		}
	}
</script>

<Modal title="Find subtitles" {onClose} width="620px" sheet>
	<form class="q" onsubmit={search}>
		<label>Languages<input class="input" bind:value={langs} placeholder="en, fr" /></label>
		{#if files.length > 1}
			<label>
				For file<select class="select" bind:value={fileId}>
					{#each files as f, i (f.id)}<option value={f.id}>Version {i + 1}</option>{/each}
				</select>
			</label>
		{/if}
		<label class="check"><input type="checkbox" bind:checked={forcedOnly} /> Forced only</label>
		<button class="btn btn-primary" disabled={busy || !list(langs).length}>
			{busy ? 'Searching…' : 'Search'}
		</button>
	</form>
	{#if error}
		<p class="err" role="alert">{error}</p>
	{:else if searched && !busy && !results.length}
		<p class="muted">No subtitles found. Check that a subtitle source is set up in Settings.</p>
	{/if}
	<ul>
		{#each results as r (r.provider + r.id)}
			<li>
				<div>
					<strong>{r.language}</strong>
					<span class="muted small">
						{joinMeta(
							r.format?.toUpperCase(),
							r.provider,
							r.is_forced && 'forced',
							r.is_hearing_impaired && 'SDH',
							r.download_count ? `${r.download_count} downloads` : null
						)}
					</span>
				</div>
				<button class="btn btn-quiet btn-sm" disabled={!!getting} onclick={() => get(r)}>
					{getting === r.provider + r.id ? 'Adding…' : 'Add'}
				</button>
			</li>
		{/each}
	</ul>
</Modal>

<style>
	.q {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: flex-end;
	}
	.q label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.q label.check {
		flex-direction: row;
		align-items: center;
		min-height: var(--hit);
		color: var(--text-hi);
	}
	.err {
		color: var(--err);
		margin-top: 12px;
	}
	ul {
		list-style: none;
		padding: 0;
		margin: 16px 0 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 10px;
		border-radius: var(--r2);
	}
	li:hover {
		background: var(--elev1);
	}
	li div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
