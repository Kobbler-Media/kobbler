<script lang="ts">
	import type { CalendarItem } from '#lib/api/types.js';
	import CalendarItems from './CalendarItems.svelte';
	import { dayName, iso, relativeDay } from './calendar.js';

	/** The month as a list of days. The current month opens at today, with the days gone by folded. */
	let {
		byDay,
		nextLabel,
		onnext
	}: {
		byDay: Map<string, CalendarItem[]>;
		nextLabel: string;
		onnext: () => void;
	} = $props();

	const today = iso(new Date());
	const days = $derived([...byDay.keys()].sort());
	const past = $derived(days.filter((d) => d < today));
	const ahead = $derived(days.filter((d) => d >= today));
	const thisMonth = $derived(days.some((d) => d.slice(0, 7) === today.slice(0, 7)));
	let unfolded = $state(false);
	const shown = $derived(thisMonth && !unfolded ? ahead : days);
</script>

{#if thisMonth && past.length && !unfolded}
	<button class="btn btn-quiet btn-sm earlier" onclick={() => (unfolded = true)}>
		Show earlier this month
	</button>
{/if}

{#each shown as date (date)}
	{const near = $derived(relativeDay(date))}
	<section class={['day', { today: date === today }]}>
		<h2>
			{#if near}<span class="near">{near}</span>{/if}
			<span class={['date', { quiet: near }]}>{dayName(date)}</span>
		</h2>
		<CalendarItems items={byDay.get(date) ?? []} />
	</section>
{:else}
	<p class="none">
		{past.length ? 'Nothing more this month.' : 'Nothing on the calendar this month.'}
	</p>
{/each}
<button class="btn btn-quiet next" onclick={onnext}>Go to {nextLabel}</button>

<style>
	.earlier {
		margin-bottom: 12px;
	}
	.day {
		display: grid;
		grid-template-columns: 190px minmax(0, 1fr);
		gap: 8px 24px;
		padding: 18px 0;
		border-top: 1px solid var(--line);
	}
	h2 {
		position: sticky;
		top: calc(var(--topbar-now, var(--topbar-h)) + 12px);
		align-self: start;
		display: flex;
		flex-direction: column;
		font-size: var(--fs-md);
		line-height: 1.35;
	}
	.near {
		font-size: var(--fs-xl);
	}
	.today .near {
		color: var(--action);
	}
	.date.quiet {
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 500;
	}
	.none {
		padding: 32px 0;
		color: var(--text-lo);
	}
	.next {
		margin-top: 8px;
	}
	@media (max-width: 699px) {
		.day {
			display: block;
			padding: 0 0 20px;
			border: 0;
		}
		h2 {
			top: var(--topbar-now, var(--topbar-h));
			z-index: 2;
			flex-direction: row;
			align-items: baseline;
			gap: 8px;
			margin: 0 -16px 10px;
			padding: 10px 16px;
			background: var(--elev2);
			transition: top 0.22s var(--ease);
		}
		.near {
			font-size: var(--fs-lg);
		}
		.date:not(.quiet) {
			font-size: var(--fs-lg);
		}
	}
</style>
