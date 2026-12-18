<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode, TvEpisodeFile, TvSeason } from '#lib/api/types.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { episodeCode, episodeName } from './episodes.js';

	let {
		episode,
		file,
		season,
		onClose
	}: { episode: TvEpisode; file: TvEpisodeFile; season: TvSeason; onClose: () => void } = $props();

	const others = $derived(
		season.episodes
			.filter((e) => e.id !== episode.id)
			.sort((a, b) => a.episode_sort_order - b.episode_sort_order)
	);
	let target = $state('');

	async function move() {
		if (!target) throw new Error('Pick the episode this file belongs to.');
		await api.moveEpisodeFile(episode.id, file.id, target);
		const to = others.find((e) => e.id === target);
		toasts.show(`File moved to ${to ? episodeCode(season, to) : 'the other episode'}`);
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title="Move this file to another episode"
	submitLabel="Move file"
	onSubmit={move}
	{onClose}
	width="480px"
>
	<p class="muted wide-p">
		Use this when a file was matched to the wrong episode. It moves on disk and is renamed to fit.
	</p>
	<label class="wide">
		Episode<select class="select" bind:value={target} required>
			<option value="" disabled>Choose an episode</option>
			{#each others as e (e.id)}<option value={e.id}>
					{episodeCode(season, e)} · {episodeName(e)}{e.is_in_library ? ' (has a file)' : ''}
				</option>{/each}
		</select>
	</label>
</EditorSheet>

<style>
	.wide-p {
		grid-column: 1 / -1;
		margin: 0;
		font-size: var(--fs-sm);
	}
</style>
