<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { itemsOf, type GuideItem } from './bundle.js';
	import type { Fav } from './favs.js';
	import FavStrip from './FavStrip.svelte';
	import { moveSpot, type Spot } from './focus.js';
	import GuideRow from './GuideRow.svelte';
	import { clock, dayLabel, ticks, type GuideChannel } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';
	import type { Kind } from './kinds.js';
	import { dayId, guideSpan } from './view.js';
	import { growRange, lineRange, sameRange, type Range } from './virtual.js';

	/** Channels down, time across, one scroller for both. Holds only the cells near the screen
	 *  and changes what it holds in whole rows and whole hours, so most scroll frames touch
	 *  nothing but the compositor. */
	let {
		store,
		now,
		start,
		favs,
		kind,
		focus = null,
		spot,
		channelHref,
		menu,
		onspot,
		onopen,
		onfav,
		onfollow,
		onmanage,
		onday
	}: {
		store: GuideStore;
		now: number;
		/** The time the grid opens at. */
		start: number;
		favs: Fav[];
		kind: Kind;
		/** A channel to open on and point out. */
		focus?: string | null;
		spot: Spot;
		channelHref: (c: GuideChannel) => string;
		menu: Snippet<[GuideChannel, () => void]>;
		onspot: (s: Spot) => void;
		onopen: (item: GuideItem, c: GuideChannel) => void;
		onfav: (f: Fav) => void;
		/** F was pressed on the card the guide points at. */
		onfollow: () => void;
		onmanage: () => void;
		/** The day at the left edge changed by scrolling. */
		onday: (id: string) => void;
	} = $props();

	const HOUR = 3_600_000;
	const HEAD_H = 33;
	const ROW_H = 70;
	const PITCH = ROW_H + 6;
	const HOUR_W = 360;
	const STEP = 3;
	/** A pointer passing over cells on its way to the buttons above is not choosing them. */
	const REST_MS = 90;
	const span = untrack(() => guideSpan(now));

	let scroller = $state<HTMLDivElement>();
	let boxW = $state(0);
	let boxH = $state(0);
	let rows = $state.raw<Range>({ from: 0, to: 0 });
	let hours = $state.raw<Range>({ from: 0, to: 0 });
	let edge = $state(untrack(() => start));
	let openMenu = $state<string | null>(null);

	const chW = $derived(
		(store.channelAt(0)?.source === 'iptv' ? 168 : 136) + (boxW > 1200 ? 12 : 0)
	);
	const top = $derived(HEAD_H + (favs.length ? ROW_H + 18 : 0));
	const x = (t: number) => ((t - span.from) / HOUR) * HOUR_W;
	const trackW = x(span.to);
	const visible = $derived({
		from: span.from + hours.from * HOUR,
		to: span.from + hours.to * HOUR
	});
	const lines = $derived(Array.from({ length: rows.to - rows.from }, (_, i) => rows.from + i));
	const itemsAt = (row: number) => {
		const c = store.channelAt(row);
		return c ? itemsOf(store.programmes(c.id)) : [];
	};
	const active = $derived.by(() => {
		if ('fav' in spot) return undefined;
		const i = itemsAt(spot.row).find((it) => it.start <= spot.at && it.end > spot.at);
		return i && `cell-${spot.row}-${i.start}`;
	});

	let frame = 0;
	let settle: ReturnType<typeof setTimeout> | undefined;
	let resting: ReturnType<typeof setTimeout> | undefined;

	function wanted() {
		const { scrollTop, scrollLeft } = scroller!;
		return {
			rows: lineRange(scrollTop - top, scrollTop + boxH - top, PITCH, store.total, 2),
			hours: lineRange(scrollLeft, scrollLeft + boxW - chW, HOUR_W, (span.to - span.from) / HOUR, 1)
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
		edge = span.from + (scroller.scrollLeft / HOUR_W) * HOUR;
		if (dayId(edge) !== before) onday(dayId(edge));
	}

	const leftFor = (t: number) => x(t) - HOUR_W * 0.3;

	/** Puts a time just inside the left edge. */
	export function jump(t: number, smooth = false) {
		scroller?.scrollTo({ left: leftFor(t), behavior: smooth ? 'smooth' : 'instant' });
	}
	export function page(direction: 1 | -1) {
		scroller?.scrollBy({ left: direction * (boxW - chW) * 0.8, behavior: 'smooth' });
	}
	/** Brings a channel and a time into view, moving only as far as it must. */
	export function reveal(row: number, t: number) {
		if (!scroller) return;
		const y = top + row * PITCH;
		const { scrollTop, scrollLeft } = scroller;
		const above = y < scrollTop + HEAD_H + PITCH;
		const below = y + PITCH > scrollTop + boxH;
		const inView = x(t) >= scrollLeft && x(t) < scrollLeft + (boxW - chW) * 0.75;
		scroller.scrollTo({
			top: above
				? Math.max(0, row ? y - HEAD_H - PITCH : 0)
				: below
					? y + 2 * PITCH - boxH
					: scrollTop,
			left: inView ? scrollLeft : leftFor(t),
			behavior: 'smooth'
		});
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.target !== scroller || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === 'f') return onfollow();
		if (e.key === 'Enter') {
			if ('fav' in spot) return onfav(favs[spot.fav]);
			const at = spot.at;
			const c = store.channelAt(spot.row);
			const item = itemsAt(spot.row).find((i) => i.start <= at && i.end > at);
			if (item && c) onopen(item, c);
			return;
		}
		const to = moveSpot(spot, e.key, {
			rows: store.total,
			favs: favs.length,
			items: itemsAt,
			now,
			span
		});
		if (!to) return;
		e.preventDefault();
		onspot(to);
		if ('fav' in to) scroller?.scrollTo({ top: 0, behavior: 'smooth' });
		else reveal(to.row, to.at);
	}

	function onpointermove(e: PointerEvent) {
		clearTimeout(resting);
		if (e.pointerType !== 'mouse' || e.buttons) return;
		const el = (e.target as Element).closest<HTMLElement>('[data-at], [data-fav]');
		if (!el) return;
		const { fav, row, at } = el.dataset;
		resting = setTimeout(
			() => onspot(fav !== undefined ? { fav: Number(fav) } : { row: Number(row), at: Number(at) }),
			REST_MS
		);
	}

	/** A finger has no hover, so its first tap shows the programme and the second opens it. */
	function pick(row: number, item: GuideItem, channel: GuideChannel, e: MouseEvent) {
		clearTimeout(resting);
		const shown = active === `cell-${row}-${item.start}`;
		const live = item.start <= now && item.end > now;
		onspot({ row, at: live ? now : item.start });
		scroller?.focus({ preventScroll: true });
		if ((e as PointerEvent).pointerType !== 'touch' || shown) onopen(item, channel);
	}

	onMount(() => {
		const ro = new ResizeObserver(() => {
			if (!scroller) return;
			const first = !boxW;
			boxW = scroller.clientWidth;
			boxH = scroller.clientHeight;
			if (first) {
				const i = focus ? store.indexOf(focus) : -1;
				// The track's width follows boxW, so it has to be laid out before it can scroll.
				queueMicrotask(() => {
					jump(start);
					if (i > 0) scroller?.scrollTo({ top: top + (i - 1) * PITCH - HEAD_H });
				});
			}
			schedule();
		});
		if (scroller) ro.observe(scroller);
		return () => {
			ro.disconnect();
			cancelAnimationFrame(frame);
			clearTimeout(settle);
			clearTimeout(resting);
		};
	});
	$effect(() => {
		void store.total;
		void top;
		untrack(schedule);
	});
</script>

<div
	class="grid"
	bind:this={scroller}
	onscroll={schedule}
	{onkeydown}
	{onpointermove}
	onpointerleave={() => clearTimeout(resting)}
	style:--ch-w="{chW}px"
	style:--row-h="{ROW_H}px"
	style:--box-w="{boxW}px"
	role="grid"
	aria-label="Programme guide"
	aria-rowcount={store.total}
	aria-activedescendant={active}
	tabindex="0"
>
	<div class="canvas" style:width="{chW + trackW}px" style:height="{top + store.total * PITCH}px">
		<div class="head" role="row">
			<span class="corner" role="columnheader">
				{dayLabel(edge, now) === 'Today' ? '' : dayLabel(edge, now)}
			</span>
			{#each ticks(visible).filter((t) => Math.abs(t - now) > 900_000) as t (t)}
				<span class="tick" role="columnheader" style:left="{chW + x(t) + 2}px">{clock(t)}</span>
			{/each}
			<b class="now" style:left="{chW + x(now)}px">{clock(now)}</b>
		</div>
		{#if favs.length}
			<div class="favs" style:top="{HEAD_H}px" role="row">
				<div class="favs-in" role="gridcell">
					<button class="favs-label" tabindex="-1" title="What you follow" onclick={onmanage}>
						<Star size={14} fill="currentColor" aria-hidden="true" /> Favs
					</button>
					<FavStrip {favs} {now} picked={'fav' in spot ? spot.fav : null} onopen={onfav} />
				</div>
			</div>
		{/if}
		{#each lines as i (i)}
			{const channel = $derived(store.channelAt(i))}
			<div class="line" role="row" aria-rowindex={i + 1} style:top="{top + i * PITCH}px">
				{#if channel}
					<GuideRow
						{channel}
						row={i}
						items={itemsAt(i)}
						ready={store.ready(i, edge)}
						window={visible}
						origin={span.from}
						{now}
						pxPerHour={HOUR_W}
						offset={chW}
						href={channelHref(channel)}
						{kind}
						focused={focus === channel.id}
						pickedAt={'row' in spot && spot.row === i ? spot.at : null}
						menuOpen={openMenu === channel.id}
						onpick={(item, e) => pick(i, item, channel, e)}
						onmenu={() => (openMenu = openMenu === channel.id ? null : channel.id)}
					>
						{#snippet menu()}{@render menuFor(channel)}{/snippet}
					</GuideRow>
				{/if}
			</div>
		{/each}
		<span class="now-line" style:left="{chW + x(now)}px" style:top="{top - 4}px" aria-hidden="true"
		></span>
	</div>
</div>

{#snippet menuFor(channel: GuideChannel)}{@render menu(channel, () => (openMenu = null))}{/snippet}

<style>
	.grid {
		--edge-fade: linear-gradient(
			90deg,
			var(--bg),
			color-mix(in srgb, var(--bg) 74%, transparent) 30%,
			color-mix(in srgb, var(--bg) 26%, transparent) 66%,
			transparent
		);
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
		background: var(--bg);
		outline: none;
		scrollbar-width: none;
	}
	.canvas {
		position: relative;
		contain: layout style;
	}
	.head {
		position: sticky;
		top: 0;
		z-index: 5;
		height: 33px;
		background: var(--bg);
	}
	.corner {
		position: sticky;
		left: 0;
		z-index: 2;
		display: block;
		width: var(--ch-w);
		height: 33px;
		padding: 7px 0 0 var(--gutter);
		background: var(--bg);
		color: var(--text-md);
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}
	.corner::after {
		content: '';
		position: absolute;
		left: 100%;
		inset-block: 0;
		width: 56px;
		pointer-events: none;
		background: var(--edge-fade);
	}
	.tick {
		position: absolute;
		top: 7px;
		color: var(--text-lo);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.now {
		position: absolute;
		top: 5px;
		z-index: 1;
		transform: translateX(-50%);
		padding: 1px 9px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	:global([data-theme='light']) .now {
		color: #fff;
	}
	.favs {
		position: absolute;
		left: 0;
		right: 0;
		height: var(--row-h);
	}
	.favs-in {
		position: sticky;
		left: 0;
		z-index: 4;
		display: flex;
		align-items: center;
		width: var(--box-w);
		height: 100%;
		background: var(--bg);
	}
	.favs-label {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		width: var(--ch-w);
		height: 100%;
		padding-left: var(--gutter);
		font-size: 14px;
		font-weight: 600;
		white-space: nowrap;
	}
	.favs-label :global(svg) {
		color: var(--acc-home);
	}
	.line {
		position: absolute;
		left: 0;
		display: flex;
		width: 100%;
		height: var(--row-h);
	}
	.now-line {
		position: absolute;
		bottom: 0;
		z-index: 2;
		width: 2px;
		margin-left: -1px;
		background: var(--acc-live);
		pointer-events: none;
	}
</style>
