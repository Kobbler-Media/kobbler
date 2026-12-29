<script lang="ts">
	import type { CalendarItem } from '#lib/api/types.js';
	import CalendarCard from './CalendarCard.svelte';
	import { dayName, type Day } from './calendar.js';

	let { week, byDay }: { week: Day[]; byDay: Map<string, CalendarItem[]> } = $props();
</script>

<div class="week">
	{#each week as d (d.date)}
		{const items = $derived(byDay.get(d.date) ?? [])}
		<section class={{ today: d.today, bare: !items.length }}>
			<h2>{dayName(d.date, 'short')}</h2>
			{#if items.length}
				<div class="cards">
					{#each items as it (it.id)}<CalendarCard item={it} />{/each}
				</div>
			{:else}
				<p class="none">Nothing</p>
			{/if}
		</section>
	{/each}
</div>

<style>
	.week {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 12px;
	}
	h2 {
		margin-bottom: 10px;
		padding-bottom: 8px;
		border-bottom: 2px solid var(--line);
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.today h2 {
		color: var(--action);
		border-color: var(--action);
	}
	.cards {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.none {
		color: var(--text-xlo);
		font-size: var(--fs-sm);
	}
	@media (max-width: 899px) {
		.week {
			grid-template-columns: 1fr;
			gap: 20px;
		}
		.bare {
			display: flex;
			gap: 12px;
			margin-bottom: -8px;
			border-bottom: 2px solid var(--line);
		}
		.bare h2 {
			border: 0;
			margin: 0;
		}
		.cards {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
		}
	}
</style>
