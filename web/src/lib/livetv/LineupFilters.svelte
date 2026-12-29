<script lang="ts">
	import type { LivetvFacets } from '#lib/api/types.js';
	import type { LineupFilters } from './lineup.js';

	let {
		filters,
		facets,
		onchange
	}: {
		filters: LineupFilters;
		facets: LivetvFacets | null;
		onchange: (patch: Partial<LineupFilters>) => void;
	} = $props();
</script>

<div class="filters">
	{#if facets?.network?.length}
		<select
			class="select"
			aria-label="Network"
			value={filters.network}
			onchange={(e) => onchange({ network: e.currentTarget.value })}
		>
			<option value="">All networks</option>
			{#each facets.network as f (f.value)}
				<option value={f.value}>{f.label} ({f.count})</option>
			{/each}
		</select>
	{/if}
	{#if facets?.type?.length}
		<select
			class="select"
			aria-label="Type"
			value={filters.kind}
			onchange={(e) => onchange({ kind: e.currentTarget.value })}
		>
			<option value="">All types</option>
			{#each facets.type as f (f.value)}
				<option value={f.value}>{f.label} ({f.count})</option>
			{/each}
		</select>
	{/if}
	<select
		class="select"
		aria-label="Status"
		value={filters.status}
		onchange={(e) => onchange({ status: e.currentTarget.value as LineupFilters['status'] })}
	>
		<option value="">On and hidden</option>
		<option value="enabled">On</option>
		<option value="hidden">Hidden</option>
		<option value="favourite">Favourites</option>
	</select>
	<select
		class="select"
		aria-label="Guide data"
		value={filters.guide}
		onchange={(e) => onchange({ guide: e.currentTarget.value as LineupFilters['guide'] })}
	>
		<option value="">Any guide data</option>
		<option value="yes">Has guide data</option>
		<option value="no">No guide data</option>
	</select>
</div>

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.select {
		width: auto;
		min-height: 40px;
		border-radius: var(--pill);
	}
	@media (max-width: 699px) {
		.filters {
			flex-direction: column;
		}
		.select {
			width: 100%;
			min-height: 48px;
		}
	}
</style>
