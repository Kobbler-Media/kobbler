<script lang="ts">
	import { page } from '$app/state';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Segmented } from '@koblibs/ui';
	import CalendarAgenda from '#lib/manage/CalendarAgenda.svelte';
	import CalendarMonth from '#lib/manage/CalendarMonth.svelte';
	import CalendarWeek from '#lib/manage/CalendarWeek.svelte';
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

	let { data } = $props();

	const KINDS = [
		{ id: 'tv', label: 'TV' },
		{ id: 'movie', label: 'Movies' },
		{ id: 'book', label: 'Books' },
		{ id: 'sport', label: 'Sports' }
	];
	const VIEWS = [
		{ value: 'month', label: 'Month' },
		{ value: 'week', label: 'Week' },
		{ value: 'list', label: 'List' }
	];

	const today = iso(new Date());
	const kinds = $derived((page.url.searchParams.get('kinds') ?? '').split(',').filter(Boolean));
	const byDay = $derived(byDate(data.items, new Set(kinds)));
	const [y, m] = $derived(data.date.split('-').map(Number));
	const week = $derived(weekOf(data.date, today));
	const isNow = $derived(
		data.view === 'week' ? week.some((d) => d.today) : data.date.slice(0, 7) === today.slice(0, 7)
	);
	const picked = $derived(page.url.searchParams.get('day') ?? (isNow ? today : null));

	const step = (dir: number) =>
		setQuery({
			day: null,
			date: data.view === 'week' ? shiftDate(data.date, dir * 7) : shiftMonth(data.date, dir)
		});
	function nextMonth() {
		void step(1);
		scrollTo({ top: 0 });
	}
	const toggleKind = (k: string) =>
		setQuery({
			kinds: (kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k]).join(',')
		});
</script>

<svelte:head><title>Calendar · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head"><h1>Calendar</h1></header>

	<div class="bar">
		<div class="nav">
			<button class="icon-btn" aria-label="Previous" onclick={() => step(-1)}>
				<ChevronLeft size={20} />
			</button>
			<span class="when" aria-live="polite">
				{data.view === 'week' ? weekLabel(week) : monthLabel(data.date)}
			</span>
			<button class="icon-btn" aria-label="Next" onclick={() => step(1)}>
				<ChevronRight size={20} />
			</button>
			{#if !isNow}
				<button class="btn btn-quiet btn-sm" onclick={() => setQuery({ date: null, day: null })}>
					Today
				</button>
			{/if}
		</div>
		<div class="filters">
			<Segmented
				label="View"
				value={data.view}
				options={VIEWS}
				onchange={(view) => void setQuery({ view })}
			/>
			<div class="kinds" role="group" aria-label="Show">
				{#each KINDS as k (k.id)}
					<button
						class="chip {k.id}"
						aria-pressed={kinds.includes(k.id)}
						onclick={() => toggleKind(k.id)}
					>
						{k.label}
					</button>
				{/each}
			</div>
		</div>
	</div>

	{#if data.view === 'week'}
		<CalendarWeek {week} {byDay} />
	{:else if data.view === 'list'}
		{#key data.date}
			<CalendarAgenda {byDay} nextLabel={monthLabel(shiftMonth(data.date, 1))} onnext={nextMonth} />
		{/key}
	{:else}
		<CalendarMonth
			grid={monthGrid(y, m - 1, today)}
			{byDay}
			{picked}
			onpick={(day) => void setQuery({ day })}
		/>
	{/if}
</div>

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 8px 16px;
		margin-bottom: 16px;
	}
	.nav,
	.filters,
	.kinds {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.filters {
		gap: 16px;
	}
	.when {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		font-weight: 650;
		min-width: 9ch;
		text-align: center;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		flex: none;
		min-height: 38px;
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.chip::before {
		content: '';
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--c);
	}
	.chip[aria-pressed='true'] {
		color: var(--text-hi);
		border-color: var(--c);
		background: color-mix(in srgb, var(--c) 18%, transparent);
	}
	.tv {
		--c: var(--acc-tv);
	}
	.movie {
		--c: var(--acc-movies);
	}
	.book {
		--c: var(--acc-books);
	}
	.sport {
		--c: var(--acc-sports);
	}
	@media (max-width: 699px) {
		.bar {
			gap: 6px;
			margin-bottom: 12px;
		}
		.nav {
			width: 100%;
			gap: 0;
		}
		.nav > :global(.btn) {
			margin-left: auto;
		}
		.nav .icon-btn:first-child {
			margin-left: -12px;
		}
		.when {
			font-size: var(--fs-lg);
		}
		.filters {
			gap: 10px;
			margin-inline: -16px;
			padding-inline: 16px;
			overflow-x: auto;
			scrollbar-width: none;
		}
		.filters > :global(.seg-bar) {
			flex: none;
			flex-wrap: nowrap;
		}
	}
</style>
