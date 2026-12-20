<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode } from '#lib/api/types.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { episodeCreate, episodeForm } from './forms.js';
	import type { ShowKind } from './kind.js';

	let {
		kind,
		seasonId,
		siblings,
		onClose
	}: {
		kind: ShowKind;
		seasonId: string;
		siblings: TvEpisode[];
		onClose: () => void;
	} = $props();
	const f = $state(untrack(() => episodeForm(undefined, siblings)));

	async function save() {
		const body = episodeCreate(f);
		if (!body) throw new Error('Give the episode a number.');
		await api.createEpisode(seasonId, body);
		toasts.show(`Added the ${kind.episode}`);
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title="Add an {kind.episode}"
	submitLabel="Add {kind.episode}"
	onSubmit={save}
	{onClose}
>
	{#if kind.id === 'tv'}
		<label>Episode number<input class="input" bind:value={f.episode_identifier} required /></label>
		<label>
			Sort position<input class="input" bind:value={f.episode_sort_order} inputmode="numeric" />
		</label>
	{/if}
	<label class="wide">
		Title<input class="input" bind:value={f.title} required={kind.id === 'sport'} />
	</label>
	<label>
		{kind.id === 'tv' ? 'Air date' : 'Date'}<input
			class="input"
			type="date"
			bind:value={f.air_date}
		/>
	</label>
	<label>Length (minutes)<input class="input" bind:value={f.runtime} inputmode="numeric" /></label>
	<label class="wide">
		Overview<textarea class="input" rows="4" bind:value={f.description}></textarea>
	</label>
</EditorSheet>
