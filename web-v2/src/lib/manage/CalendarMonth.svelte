<script lang="ts">
	import type { CalendarItem } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import CalendarItems from './CalendarItems.svelte';
	import { dayName, type Day } from './calendar.js';

	/** The month grid: covers on wide screens, dots on phones. The picked day lists underneath. */
	let {
		grid,
		byDay,
		picked,
		onpick
	}: {
		grid: Day[][];
		byDay: Map<string, CalendarItem[]>;
		picked: string | null;
		onpick: (date: string) => void;
	} = $props();

	const pickedItems = $derived(picked ? (byDay.get(picked) ?? []) : []);
	const names = (items: CalendarItem[]) =>
		items
			.slice(0, 2)
			.map((i) => i.title)
			.join(', ') + (items.length > 2 ? ` +${items.length - 2}` : '');
</script>

<div class="month">
	{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as w (w)}
		<div class="wh" aria-hidden="true">{w}</div>
	{/each}
	{#each grid.flat() as d (d.date)}
		{@const items = byDay.get(d.date) ?? []}
		<button
			class="cell"
			class:out={!d.inMonth}
			class:today={d.today}
			aria-pressed={picked === d.date}
			aria-label="{dayName(d.date)}: {items.length} item{items.length === 1 ? '' : 's'}"
			onclick={() => onpick(d.date)}
		>
			<span class="num">{d.day}</span>
			{#if items.length}
				<span class="dots">
					{#each items.slice(0, 4) as it (it.id)}<span class="dot {it.media_type}"></span>{/each}
				</span>
				<span class="posters">
					{#each items.slice(0, 3) as it (it.id)}
						<span class="mini"><Art src={it.image_url} seed={it.title} ratio="2 / 3" /></span>
					{/each}
				</span>
				<span class="names">{names(items)}</span>
			{/if}
		</button>
	{/each}
</div>

{#if picked}
	<section class="picked" aria-live="polite">
		<h2>{dayName(picked)}</h2>
		{#if pickedItems.length}
			<CalendarItems items={pickedItems} />
		{:else}
			<p class="none">Nothing on this day.</p>
		{/if}
	</section>
{/if}

<style>
	.month {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 4px;
	}
	.wh {
		padding: 4px 8px;
		color: var(--text-lo);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.cell {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-height: 128px;
		min-width: 0;
		padding: 8px;
		border-radius: var(--r2);
		background: var(--elev1);
		text-align: left;
	}
	.cell:hover {
		background: var(--elev2);
	}
	.cell[aria-pressed='true'] {
		background: var(--elev2);
		box-shadow: inset 0 0 0 2px var(--action);
	}
	.cell.out {
		opacity: 0.45;
	}
	.num {
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	.today .num {
		display: inline-grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--action);
		color: var(--on-action);
	}
	.dots {
		display: none;
	}
	.dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
	}
	.tv {
		background: var(--acc-tv);
	}
	.movie {
		background: var(--acc-movies);
	}
	.book {
		background: var(--acc-books);
	}
	.sport {
		background: var(--acc-sports);
	}
	.posters {
		display: flex;
		gap: 4px;
	}
	.mini {
		display: block;
		width: 30%;
		max-width: 56px;
		border-radius: 4px;
		overflow: hidden;
	}
	.names {
		font-size: var(--fs-xs);
		color: var(--text-md);
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.picked {
		margin-top: 24px;
	}
	h2 {
		font-size: var(--fs-lg);
		margin-bottom: 10px;
	}
	.none {
		color: var(--text-lo);
	}
	@media (max-width: 899px) {
		.month {
			gap: 2px;
		}
		.wh {
			padding: 4px 0;
			text-align: center;
		}
		.cell {
			align-items: center;
			gap: 4px;
			min-height: 48px;
			padding: 4px 0;
		}
		.num {
			line-height: 26px;
		}
		.posters,
		.names {
			display: none;
		}
		.dots {
			display: flex;
			gap: 3px;
		}
		.picked {
			margin-top: 16px;
		}
	}
</style>
