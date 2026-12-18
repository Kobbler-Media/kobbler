<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvSeason } from '#lib/api/types.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { seasonCreate, seasonForm, seasonPatch } from './forms.js';
	import { seasonLabel } from './episodes.js';

	let {
		showId,
		season,
		siblings = [],
		onClose
	}: { showId: string; season?: TvSeason; siblings?: TvSeason[]; onClose: () => void } = $props();
	const f = $state(untrack(() => seasonForm(season, siblings)));
	const editing = untrack(() => !!season);

	async function save() {
		if (season) {
			await api.updateSeason(season.id, seasonPatch(f));
			toasts.show(`${seasonLabel(season)} saved`);
		} else {
			const body = seasonCreate(f);
			if (!body) throw new Error('Give the season a number.');
			await api.createSeason(showId, body);
			toasts.show('Season added');
		}
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title={season ? `Edit ${seasonLabel(season)}` : 'Add a season'}
	submitLabel={season ? 'Save' : 'Add season'}
	onSubmit={save}
	{onClose}
>
	{#if !editing}
		<label>
			Season number<input
				class="input"
				bind:value={f.season_identifier}
				inputmode="numeric"
				required
			/>
		</label>
		<label>
			Sort position<input class="input" bind:value={f.season_sort_order} inputmode="numeric" />
		</label>
	{/if}
	<label class="wide">
		Title<input class="input" bind:value={f.title} placeholder="Season {f.season_identifier}" />
	</label>
	<label>First aired<input class="input" type="date" bind:value={f.air_date} /></label>
	<label>
		Episode count<input class="input" bind:value={f.episode_count} inputmode="numeric" />
	</label>
	<label class="check wide">
		<input type="checkbox" bind:checked={f.is_special} /> Specials (not a numbered season)
	</label>
	<label class="wide">
		Overview<textarea class="input" rows="4" bind:value={f.description}></textarea>
	</label>
</EditorSheet>
