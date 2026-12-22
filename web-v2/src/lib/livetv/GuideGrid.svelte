<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import GuideRow from './GuideRow.svelte';
	import { clock, dayLabel, ticks, type GuideChannel, type GuideProgramme } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';
	import { dayId, guideSpan } from './view.js';
	import { growRange, lineRange, sameRange, type Range } from './virtual.js';

	/** Channels down, time across, one scroller for both. Holds only the cells near the screen
	 *  and changes what it holds in whole rows and whole hours, so most scroll frames touch
	 *  nothing but the compositor. */
	let {
		store,
		now,
		start,
		focus = null,
		selectedId = null,
		channelHref,
		onselect,
		onday
	}: {
		store: GuideStore;
		now: number;
		/** The time the grid opens at. */
		start: number;
		/** A channel to open on and point out. */
		focus?: string | null;
		selectedId?: string | null;
		channelHref: (c: GuideChannel) => string;
		onselect: (p: GuideProgramme, c: GuideChannel) => void;
		/** The day at the left edge changed by scrolling. */
		onday: (id: string) => void;
	} = $props();

	const HOUR = 3_600_000;
	const HEAD_H = 36;
	const STEP = 3;
	const span = untrack(() => guideSpan(now));

	let scroller = $state<HTMLDivElement>();
	let boxW = $state(0);
	let boxH = $state(0);
	let rows = $state.raw<Range>({ from: 0, to: 0 });
	let hours = $state.raw<Range>({ from: 0, to: 0 });
	let edge = $state(untrack(() => start));

	const phone = $derived(boxW < 700);
	const chW = $derived(phone ? 92 : 208);
	const pxPerHour = $derived(phone ? 216 : 300);
	const rowH = $derived(
		Math.max(phone ? 60 : 64, Math.min(96, Math.floor((boxH - HEAD_H) / Math.max(1, store.total))))
	);
	const x = (t: number) => ((t - span.from) / HOUR) * pxPerHour;
	const trackW = $derived(x(span.to));
	const visible = $derived({
		from: span.from + hours.from * HOUR,
		to: span.from + hours.to * HOUR
	});
	const lines = $derived(Array.from({ length: rows.to - rows.from }, (_, i) => rows.from + i));
	const offNow = $derived(Math.abs(edge - now) > 2 * HOUR);

	let frame = 0;
	let settle: ReturnType<typeof setTimeout> | undefined;

	function wanted() {
		const { scrollTop, scrollLeft } = scroller!;
		return {
			rows: lineRange(scrollTop, scrollTop + boxH - HEAD_H, rowH, store.total, 2),
			hours: lineRange(
				scrollLeft,
				scrollLeft + boxW - chW,
				pxPerHour,
				(span.to - span.from) / HOUR,
				1
			)
		};
	}

	function draw() {
		frame = 0;
		if (!scroller || !boxW) return;
		const want = wanted();
		if (!sameRange(want.hours, hours)) hours = want.hours;
		const next = growRange(rows, want.rows, STEP);
		if (!sameRange(next, rows)) rows = next;
		if (!sameRange(next, want.rows)) return schedule();
		clearTimeout(settle);
		settle = setTimeout(rest, 90);
	}
	const schedule = () => (frame ||= requestAnimationFrame(draw));

	/** Scrolling stopped: fetch what is on screen and name the day. */
	function rest() {
		if (!scroller) return;
		const want = wanted();
		store.want(want.rows, {
			from: span.from + want.hours.from * HOUR,
			to: span.from + want.hours.to * HOUR
		});
		const before = dayId(edge);
		edge = span.from + (scroller.scrollLeft / pxPerHour) * HOUR;
		if (dayId(edge) !== before) onday(dayId(edge));
	}

	/** Puts a time just inside the left edge. */
	export function jump(t: number) {
		scroller?.scrollTo({ left: x(t) - pxPerHour / 4 });
	}
	export function page(direction: 1 | -1) {
		scroller?.scrollBy({ left: direction * (boxW - chW) * 0.8, behavior: 'smooth' });
	}

	onMount(() => {
		const ro = new ResizeObserver(() => {
			if (!scroller) return;
			const first = !boxW;
			const at = span.from + (scroller.scrollLeft / pxPerHour) * HOUR;
			boxW = scroller.clientWidth;
			boxH = scroller.clientHeight;
			if (first) {
				const i = focus ? store.indexOf(focus) : -1;
				// The track's width follows boxW, so it has to be laid out before it can scroll.
				queueMicrotask(() => {
					jump(start);
					if (i > 0) scroller?.scrollTo({ top: (i - 1) * rowH });
				});
			} else queueMicrotask(() => scroller?.scrollTo({ left: x(at) }));
			schedule();
		});
		if (scroller) ro.observe(scroller);
		return () => {
			ro.disconnect();
			cancelAnimationFrame(frame);
			clearTimeout(settle);
		};
	});
	$effect(() => {
		void store.total;
		void rowH;
		untrack(schedule);
	});
</script>

<div
	class="grid"
	bind:this={scroller}
	onscroll={schedule}
	style:--ch-w="{chW}px"
	style:--row-h="{rowH}px"
	style:--hour-w="{pxPerHour}px"
	role="grid"
	aria-label="Programme guide"
	aria-rowcount={store.total}
	tabindex="-1"
>
	<div class="canvas" style:width="{chW + trackW}px" style:height="{HEAD_H + store.total * rowH}px">
		<div class="head" role="row">
			<button class="corner" onclick={() => jump(now)} aria-label="Back to now" role="columnheader">
				<span>{dayLabel(edge, now)}</span>
				{#if offNow}<span class="back-now">Now</span>{/if}
			</button>
			{#each ticks(visible) as t (t)}
				<span class="tick" role="columnheader" style:transform="translateX({chW + x(t)}px)">
					{clock(t)}
				</span>
			{/each}
		</div>
		{#each lines as i (i)}
			{const channel = $derived(store.channelAt(i))}
			<div
				class="line"
				role="row"
				aria-rowindex={i + 1}
				style:transform="translateY({HEAD_H + i * rowH}px)"
			>
				{#if channel}
					<GuideRow
						{channel}
						programmes={store.programmes(channel.id)}
						ready={store.ready(i, edge)}
						window={visible}
						origin={span.from}
						{now}
						{pxPerHour}
						offset={chW}
						href={channelHref(channel)}
						focused={focus === channel.id}
						{selectedId}
						onselect={(p) => onselect(p, channel)}
					/>
				{/if}
			</div>
		{/each}
		<span class="now-line" style:transform="translateX({chW + x(now)}px)" aria-hidden="true"></span>
	</div>
</div>

<style>
	.grid {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
		border-top: 1px solid var(--line-soft);
		outline: none;
		scrollbar-width: thin;
	}
	.canvas {
		position: relative;
		contain: layout style;
	}
	.head {
		position: sticky;
		top: 0;
		z-index: 3;
		height: 36px;
		background: var(--bg);
		border-bottom: 1px solid var(--line-soft);
	}
	.corner {
		position: sticky;
		left: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: var(--ch-w);
		height: 35px;
		padding: 0 8px 0 16px;
		background: var(--bg);
		font-size: var(--fs-xs);
		font-weight: 650;
		white-space: nowrap;
	}
	.back-now {
		padding: 2px 8px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
	}
	.tick {
		position: absolute;
		top: 0;
		left: 0;
		height: 35px;
		display: flex;
		align-items: center;
		padding-left: 8px;
		border-left: 1px solid var(--line-soft);
		font-size: var(--fs-xs);
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.line {
		position: absolute;
		top: 0;
		left: 0;
		display: flex;
		width: 100%;
		height: var(--row-h);
		border-bottom: 1px solid var(--line-soft);
		contain: layout style;
	}
	.now-line {
		position: absolute;
		top: 36px;
		bottom: 0;
		left: 0;
		z-index: 1;
		width: 2px;
		margin-left: -1px;
		background: var(--acc-live);
		pointer-events: none;
	}
	@media (max-width: 699px) {
		.grid {
			scrollbar-width: none;
		}
		.corner {
			flex-direction: column;
			align-items: flex-start;
			justify-content: center;
			padding: 0 4px 0 12px;
			line-height: 1.15;
		}
		.back-now {
			padding: 0 6px;
			font-size: 10px;
		}
	}
</style>
