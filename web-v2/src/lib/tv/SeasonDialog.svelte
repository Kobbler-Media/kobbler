<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvSeason } from '#lib/api/types.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { seasonCreate, seasonForm, seasonPatch } from './forms.js';
	import type { ShowKind } from './kind.js';

	let {
		kind,
		showId,
		season,
		siblings = [],
		onClose
	}: {
		kind: ShowKind;
		showId: string;
		season?: TvSeason;
		siblings?: TvSeason[];
		onClose: () => void;
	} = $props();
	const f = $state(untrack(() => seasonForm(season, siblings)));
	const editing = untrack(() => !!season);

	async function save() {
		if (season) {
			await api.updateSeason(season.id, seasonPatch(f));
			toasts.show(`${kind.seasonLabel(season)} saved`);
		} else {
			const body = seasonCreate(f);
			if (!body)
				throw new Error(kind.id === 'tv' ? 'Give the season a number.' : 'Say which season it is.');
			await api.createSeason(showId, body);
			toasts.show('Season added');
		}
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title={season ? `Edit ${kind.seasonLabel(season)}` : 'Add a season'}
	submitLabel={season ? 'Save' : 'Add season'}
	onSubmit={save}
	{onClose}
>
	{#if !editing}
		<label>
			{kind.id === 'tv' ? 'Season number' : 'Season, such as 2026 or 2026-2027'}<input
				class="input"
				bind:value={f.season_identifier}
				inputmode={kind.id === 'tv' ? 'numeric' : 'text'}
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
		Number of {kind.episode}s<input
			class="input"
			bind:value={f.episode_count}
			inputmode="numeric"
		/>
	</label>
	{#if kind.id === 'tv'}
		<label class="check wide">
			<input type="checkbox" bind:checked={f.is_special} /> Specials (not a numbered season)
		</label>
	{/if}
	<label class="wide">
		Overview<textarea class="input" rows="4" bind:value={f.description}></textarea>
	</label>
</EditorSheet>
