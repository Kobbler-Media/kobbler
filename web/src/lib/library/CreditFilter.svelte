<script lang="ts">
	import type { FilmFilter } from './filmography.js';

	let { filter = $bindable() }: { filter: FilmFilter } = $props();
</script>

<div class="filters">
	<select class="select" aria-label="Credit type" bind:value={filter.type}>
		<option value="all">Acting and crew</option>
		<option value="cast">Acting</option>
		<option value="crew">Crew</option>
	</select>
	<select class="select" aria-label="Media" bind:value={filter.media}>
		<option value="all">Movies and TV</option>
		<option value="movie">Movies</option>
		<option value="tv">TV</option>
	</select>
</div>

<style>
	.filters {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		padding: 16px var(--gutter) 0;
	}
	.filters .select {
		width: auto;
	}
</style>
