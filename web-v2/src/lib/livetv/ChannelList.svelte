<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Snippet } from 'svelte';
	import ChannelRow from './ChannelRow.svelte';
	import type { GuideChannel, GuideRow } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';
	import {
		cellsIn,
		growRange,
		layoutSections,
		sameRange,
		visibleLines,
		type Range
	} from './virtual.js';

	/** What is on now, channel by channel. Scrolls with the page and only ever holds the rows on
	 *  screen, so fifty thousand channels cost the same as fifty. */
	let {
		store,
		lead,
		label,
		limit = Infinity,
		now,
		menu
	}: {
		store: GuideStore;
		/** Short lists shown first: favourites, recently watched. */
		lead: { id: string; label: string; rows: GuideRow[] }[];
		label: string;
		/** Show only this many of the store's channels. */
		limit?: number;
		now: number;
		menu: Snippet<[GuideChannel, () => void]>;
	} = $props();

	const HOUR = 3_600_000;
	let box = $state<HTMLDivElement>();
	let width = $state(0);
	let openMenu = $state<string | null>(null);
	let range = $state.raw<Range>({ from: 0, to: 0 });

	const cols = $derived(Math.max(1, Math.min(5, Math.floor(width / 380))));
	const layout = $derived(
		layoutSections(
			[
				...lead.map((s) => ({ id: s.id, label: s.label, count: s.rows.length })),
				{ id: 'all', label, count: Math.min(limit, store.total) }
			],
			cols,
			cols === 1 ? 84 : 88,
			44
		)
	);
	const cells = $derived(cellsIn(layout, range));
	const hour = $derived(Math.floor(now / HOUR) * HOUR);

	// A lead row's own programmes are from page load; the store's are fresher where it has them.
	const programmesOf = (r: GuideRow) => {
		const fresh = store.programmes(r.channel.id);
		return fresh.length ? fresh : r.programmes;
	};

	let originY = 0;
	let frame = 0;
	let settle: ReturnType<typeof setTimeout> | undefined;

	function target(): Range {
		const top = scrollY - originY;
		return visibleLines(layout, top, top + innerHeight, 3);
	}

	function draw() {
		frame = 0;
		const want = target();
		const next = growRange(range, want, cols === 1 ? 2 : 1);
		if (!sameRange(next, range)) range = next;
		if (sameRange(next, want)) {
			// Only ask for what the finger came to rest on.
			clearTimeout(settle);
			settle = setTimeout(load, 90);
		} else schedule();
	}
	const schedule = () => (frame ||= requestAnimationFrame(draw));

	function load() {
		const all = cellsIn(layout, target()).filter((c) => c.section === 'all');
		if (all.length)
			store.want(
				{ from: all[0].index, to: all[all.length - 1].index + 1 },
				{ from: hour, to: hour + 4 * HOUR }
			);
	}

	function measure() {
		if (!box) return;
		originY = box.getBoundingClientRect().top + scrollY;
		width = box.clientWidth;
		schedule();
	}
	onMount(() => {
		const ro = new ResizeObserver(measure);
		if (box) ro.observe(box);
		addEventListener('resize', measure);
		return () => {
			ro.disconnect();
			removeEventListener('resize', measure);
			cancelAnimationFrame(frame);
			clearTimeout(settle);
		};
	});
	$effect(() => {
		void layout;
		void hour;
		untrack(measure);
	});

	function rowOf(section: string, i: number): GuideRow | null {
		if (section !== 'all') {
			const row = lead.find((s) => s.id === section)?.rows[i];
			return row ? { channel: row.channel, programmes: programmesOf(row) } : null;
		}
		const channel = store.channelAt(i);
		return channel ? { channel, programmes: store.programmes(channel.id) } : null;
	}
</script>

<svelte:window onscroll={schedule} />

<div class="list" bind:this={box} style:height="{layout.height}px" style:--cols={cols}>
	{#each layout.sections as s (s.id)}
		<h2 style:transform="translateY({s.top}px)">
			{s.label} <span class="count">{s.count.toLocaleString('en-GB')}</span>
		</h2>
	{/each}
	{#each cells as c (c.section + c.index)}
		{const row = $derived(rowOf(c.section, c.index))}
		{const key = $derived(c.section + c.index)}
		<div
			class="cell"
			style:height="{layout.rowH}px"
			style:transform="translate({c.col * 100}%, {c.top}px)"
		>
			{#if row}
				<ChannelRow
					channel={row.channel}
					programmes={row.programmes}
					{now}
					ready={c.section !== 'all' || store.ready(c.index, now)}
					menuOpen={openMenu === key}
					onmenu={() => (openMenu = openMenu === key ? null : key)}
				>
					{#snippet menu()}{@render menuFor(row.channel)}{/snippet}
				</ChannelRow>
			{/if}
		</div>
	{/each}
</div>

{#snippet menuFor(channel: GuideChannel)}{@render menu(channel, () => (openMenu = null))}{/snippet}

<style>
	.list {
		position: relative;
		contain: layout style;
	}
	h2,
	.cell {
		position: absolute;
		top: 0;
		left: 0;
	}
	h2 {
		height: 44px;
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: var(--fs-lg);
	}
	.count {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 500;
	}
	.cell {
		width: calc(100% / var(--cols));
		padding: 4px 12px 4px 0;
	}
	@media (max-width: 699px) {
		.cell {
			padding: 0;
			border-bottom: 1px solid var(--line-soft);
		}
	}
</style>
