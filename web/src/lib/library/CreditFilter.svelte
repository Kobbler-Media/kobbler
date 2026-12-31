<script lang="ts">
	import Choice from '#lib/ui/Choice.svelte';
	import type { FilmFilter } from './filmography.js';

	let { filter = $bindable() }: { filter: FilmFilter } = $props();

	const TYPES = [
		{ id: 'all', label: 'Acting and crew' },
		{ id: 'cast', label: 'Acting' },
		{ id: 'crew', label: 'Crew' }
	];
	const MEDIA = [
		{ id: 'all', label: 'Movies and TV' },
		{ id: 'movie', label: 'Movies' },
		{ id: 'tv', label: 'TV' }
	];
</script>

<div class="filters">
	<Choice
		label="Credit type"
		options={TYPES}
		value={filter.type}
		on={filter.type !== 'all'}
		onchange={(type) => (filter = { ...filter, type: type as FilmFilter['type'] })}
	/>
	<Choice
		label="Media"
		options={MEDIA}
		value={filter.media}
		on={filter.media !== 'all'}
		onchange={(media) => (filter = { ...filter, media: media as FilmFilter['media'] })}
	/>
</div>

<style>
	.filters {
		display: flex;
		gap: 8px 26px;
		flex-wrap: wrap;
		padding: 16px var(--gutter) 0;
	}
</style>
