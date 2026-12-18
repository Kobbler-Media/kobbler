<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode } from '#lib/api/types.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { episodeCreate, episodeForm, episodePatch } from './forms.js';

	let {
		seasonId,
		episode,
		siblings = [],
		onClose
	}: {
		seasonId: string;
		episode?: TvEpisode;
		siblings?: TvEpisode[];
		onClose: () => void;
	} = $props();
	const f = $state(untrack(() => episodeForm(episode, siblings)));
	const editing = untrack(() => !!episode);

	async function save() {
		if (episode) {
			await api.updateEpisode(episode.id, episodePatch(f));
			toasts.show('Episode saved');
		} else {
			const body = episodeCreate(f);
			if (!body) throw new Error('Give the episode a number.');
			await api.createEpisode(seasonId, body);
			toasts.show('Episode added');
		}
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title={episode ? 'Edit episode' : 'Add an episode'}
	submitLabel={episode ? 'Save' : 'Add episode'}
	onSubmit={save}
	{onClose}
>
	{#if !editing}
		<label>Episode number<input class="input" bind:value={f.episode_identifier} required /></label>
		<label>
			Sort position<input class="input" bind:value={f.episode_sort_order} inputmode="numeric" />
		</label>
	{/if}
	<label class="wide">Title<input class="input" bind:value={f.title} /></label>
	<label>Air date<input class="input" type="date" bind:value={f.air_date} /></label>
	<label>Length (minutes)<input class="input" bind:value={f.runtime} inputmode="numeric" /></label>
	<label class="wide">
		Overview<textarea class="input" rows="4" bind:value={f.description}></textarea>
	</label>
</EditorSheet>
