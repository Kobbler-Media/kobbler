<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode, TvEpisodeFile, TvSeason } from '#lib/api/types.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import type { ShowKind } from './kind.js';

	let {
		kind,
		episode,
		file,
		season,
		onClose
	}: {
		kind: ShowKind;
		episode: TvEpisode;
		file: TvEpisodeFile;
		season: TvSeason;
		onClose: () => void;
	} = $props();

	const others = $derived(
		kind
			.groups(season)
			.flatMap((g) => g.episodes)
			.filter((e) => e.id !== episode.id)
	);
	let target = $state('');

	async function move() {
		if (!target) throw new Error(`Pick the ${kind.episode} this file belongs to.`);
		await api.moveEpisodeFile(episode.id, file.id, target);
		const to = others.find((e) => e.id === target);
		toasts.show(`File moved to ${to ? kind.ref(season, to) : `the other ${kind.episode}`}`);
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title="Move this file to another {kind.episode}"
	submitLabel="Move file"
	onSubmit={move}
	{onClose}
	width="480px"
>
	<p class="muted wide-p">
		Use this when a file was matched to the wrong {kind.episode}. It moves on disk and is renamed to
		fit.
	</p>
	<label class="wide">
		<span class="noun">{kind.episode}</span><select class="select" bind:value={target} required>
			<option value="" disabled>Choose an {kind.episode}</option>
			{#each others as e (e.id)}<option value={e.id}>
					{kind.heading(season, e)}{e.is_in_library ? ' (has a file)' : ''}
				</option>{/each}
		</select>
	</label>
</EditorSheet>

<style>
	.noun {
		text-transform: capitalize;
	}
	.wide-p {
		grid-column: 1 / -1;
		margin: 0;
		font-size: var(--fs-sm);
	}
</style>
