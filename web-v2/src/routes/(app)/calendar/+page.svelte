<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { CalendarItem } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import Segmented from '#lib/manage/Segmented.svelte';
	import CalendarCard from '#lib/manage/CalendarCard.svelte';
	import {
		byDate,
		iso,
		monthGrid,
		monthLabel,
		shiftDate,
		shiftMonth,
		weekLabel,
		weekOf
	} from '#lib/manage/calendar.js';
	import { setQuery } from '#lib/manage/query.js';
	import { appLink } from '#lib/media/links.js';
	import { episodeLabel } from '#lib/media/format.js';

	let { data } = $props();

	const KINDS = [
		{ id: 'tv', label: 'TV' },
		{ id: 'movie', label: 'Movies' },
		{ id: 'book', label: 'Books' },
		{ id: 'sport', label: 'Sports' }
	];
	let kinds = $state<string[]>([]);
	let picked = $state<string | null>(null);

	const map = $derived(byDate(data.items, new Set(kinds)));
	const today = iso(new Date());
	const [y, m] = $derived(data.date.split('-').map(Number));
	const grid = $derived(monthGrid(y, m - 1, today));
	const week = $derived(weekOf(data.date, today));
	const agenda = $derived(grid.flat().filter((d) => d.inMonth && map.has(d.date)));
	const pickedItems = $derived(picked ? (map.get(picked) ?? []) : []);

	function step(dir: number) {
		picked = null;
		void setQuery({
			date: data.view === 'week' ? shiftDate(data.date, dir * 7) : shiftMonth(data.date, dir)
		});
	}
	const toggleKind = (k: string) =>
		(kinds = kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k]);
	const dayName = (date: string, style: 'long' | 'short' = 'long') => {
		const [yy, mm, dd] = date.split('-').map(Number);
		return new Date(yy, mm - 1, dd).toLocaleDateString('en-GB', {
			weekday: style,
			day: 'numeric',
			month: style === 'long' ? 'long' : 'short'
		});
	};
</script>

<svelte:head><title>Calendar · kobbler</title></svelte:head>

{#snippet dayList(items: CalendarItem[])}
	<ul class="day-list">
		{#each items as it (it.id)}
			<li>
				<a href={appLink(it.link)}>
					<span class="thumb"><Art src={it.image_url} alt="" seed={it.title} ratio="2 / 3" /></span>
					<span class="txt">
						<strong>{it.title}</strong>{#if it.subtitle}<span class="muted">
								{episodeLabel(it.subtitle)}
							</span>{/if}
					</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<div class="page">
	<header class="page-head">
		<h1>Calendar</h1>
		<Segmented
			label="View"
			value={data.view}
			onchange={(v) => setQuery({ view: v === 'month' ? null : v })}
			options={[
				{ id: 'month', label: 'Month' },
				{ id: 'week', label: 'Week' }
			]}
		/>
	</header>

	<div class="bar">
		<div class="nav">
			<button class="icon-btn ringed" aria-label="Previous {data.view}" onclick={() => step(-1)}>
				<ChevronLeft size={20} />
			</button>
			<h2>{data.view === 'week' ? weekLabel(week) : monthLabel(data.date)}</h2>
			<button class="icon-btn ringed" aria-label="Next {data.view}" onclick={() => step(1)}>
				<ChevronRight size={20} />
			</button>
			<button class="btn btn-quiet btn-sm" onclick={() => setQuery({ date: null })}>Today</button>
		</div>
		<div class="kinds" role="group" aria-label="Show">
			{#each KINDS as k (k.id)}
				<button
					class="chip"
					aria-pressed={kinds.length === 0 || kinds.includes(k.id)}
					onclick={() => toggleKind(k.id)}
				>
					{k.label}
				</button>
			{/each}
		</div>
	</div>

	{#if data.view === 'week'}
		<div class="week">
			{#each week as d (d.date)}
				{@const items = map.get(d.date) ?? []}
				<section class="wday" class:today={d.today}>
					<h3>{dayName(d.date, 'short')}</h3>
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
	{:else}
		<div class="month">
			{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as w (w)}<div
					class="wh"
					aria-hidden="true"
				>
					{w}
				</div>{/each}
			{#each grid as row, ri (ri)}
				{#each row as d (d.date)}
					{@const items = map.get(d.date) ?? []}
					<button
						class="cell"
						class:out={!d.inMonth}
						class:today={d.today}
						class:sel={picked === d.date}
						disabled={!items.length}
						aria-label="{dayName(d.date)}: {items.length} item{items.length === 1 ? '' : 's'}"
						onclick={() => (picked = picked === d.date ? null : d.date)}
					>
						<span class="num">{d.day}</span>
						<span class="posters">
							{#each items.slice(0, 3) as it (it.id)}<span class="mini">
									<Art src={it.image_url} alt="" seed={it.title} ratio="2 / 3" />
								</span>{/each}
						</span>
						{#if items.length}<span class="names">
								{items
									.slice(0, 2)
									.map((i) => i.title)
									.join(', ')}{items.length > 2 ? ` +${items.length - 2}` : ''}
							</span>{/if}
					</button>
				{/each}
			{/each}
		</div>

		{#if picked && pickedItems.length}
			<section class="picked">
				<h3>{dayName(picked)}</h3>
				{@render dayList(pickedItems)}
			</section>
		{/if}

		<div class="agenda">
			{#if agenda.length === 0}
				<p class="empty">Nothing on the calendar this month.</p>
			{/if}
			{#each agenda as d (d.date)}
				<section>
					<h3 class:today={d.today}>{dayName(d.date)}</h3>
					{@render dayList(map.get(d.date) ?? [])}
				</section>
			{/each}
		</div>
	{/if}
</div>

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 12px;
		align-items: center;
		margin-bottom: 16px;
	}
	.nav {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.nav h2 {
		font-size: var(--fs-xl);
		min-width: 9ch;
		text-align: center;
	}
	.kinds {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.chip {
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.chip[aria-pressed='true'] {
		color: var(--text-hi);
		border-color: var(--line);
		background: var(--elev2);
	}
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
		padding: 8px;
		border-radius: var(--r2);
		background: var(--elev1);
		text-align: left;
		min-width: 0;
	}
	.cell:disabled {
		cursor: default;
	}
	.cell:not(:disabled):hover,
	.cell.sel {
		background: var(--elev2);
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
	.posters {
		display: flex;
		gap: 4px;
	}
	.mini {
		display: block;
		width: 30%;
		max-width: 40px;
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
		margin-top: 20px;
		padding: 16px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	.agenda {
		display: none;
	}
	h3 {
		font-size: var(--fs-md);
		margin-bottom: 8px;
	}
	h3.today {
		color: var(--action);
	}
	.day-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: 4px;
	}
	.day-list a {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px;
		border-radius: var(--r2);
		min-height: 64px;
	}
	.day-list a:hover {
		background: var(--elev2);
	}
	.thumb {
		display: block;
		width: 40px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.txt .muted {
		font-size: var(--fs-sm);
	}
	.week {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 12px;
	}
	.wday h3 {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.wday.today h3 {
		color: var(--action);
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
		.month,
		.picked {
			display: none;
		}
		.agenda {
			display: flex;
			flex-direction: column;
			gap: 20px;
		}
		.week {
			grid-template-columns: 1fr;
		}
		.cards {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
		}
	}
</style>
