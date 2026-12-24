<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Star from '@lucide/svelte/icons/star';
	import type { Snippet } from 'svelte';
	import { bundleTitle, faceOf, isBundle, type GuideItem } from './bundle.js';
	import ChannelMark from './ChannelMark.svelte';
	import { follows } from './follows.svelte.js';
	import { airState, clock, type GuideChannel, type Window } from './guide.js';
	import { isKind, type Kind } from './kinds.js';
	import { watchChannelHref } from './links.js';
	import { tintVars } from './tint.js';

	let {
		channel,
		row,
		items,
		ready,
		window: w,
		origin,
		now,
		pxPerHour,
		offset,
		href,
		kind,
		focused,
		pickedAt,
		menuOpen,
		onpick,
		onmenu,
		menu
	}: {
		channel: GuideChannel;
		row: number;
		items: GuideItem[];
		/** This window's programmes have arrived. */
		ready: boolean;
		window: Window;
		/** The time at the start of the track. */
		origin: number;
		now: number;
		pxPerHour: number;
		/** Width of the channel column the track starts after. */
		offset: number;
		href: string;
		kind: Kind;
		focused: boolean;
		/** The moment the guide points at in this row, if it is this row. */
		pickedAt: number | null;
		menuOpen: boolean;
		onpick: (item: GuideItem, e: MouseEvent) => void;
		onmenu: () => void;
		menu: Snippet;
	} = $props();

	const HOUR = 3_600_000;
	const GAP = 4;
	/** Narrower than this a cell is only a mark: there is no room for a word. */
	const TEXT_FROM = 44;
	const ART_FROM = 215;

	const x = (t: number) => offset + ((t - origin) / HOUR) * pxPerHour;
	const widthOf = (i: GuideItem) => Math.max(3, ((i.end - i.start) / HOUR) * pxPerHour - GAP);
	const cells = $derived(items.filter((i) => i.end > w.from && i.start < w.to));
	const bare = $derived(ready && !cells.length);
	// The hour before and after the screen is mounted too, so the left edge is somewhere in here.
	const edge = $derived({ from: w.from + HOUR, to: w.from + 2 * HOUR });
	// Only a cell that can straddle the left edge before the window next moves needs a title that
	// follows the scroll; a sticky layer for every cell is what makes a grid like this stutter.
	const follow = (i: GuideItem) => i.start < edge.to && i.end > edge.from;
	const room = (i: GuideItem, width: number) =>
		Math.min(width, Math.max(ART_FROM, x(i.end) - x(edge.from + HOUR / 2) - GAP));
	const dot = (i: GuideItem) => i.shows.some((s) => s.recording);
	const label = (i: GuideItem) =>
		`${bundleTitle(i.shows)}, ${clock(i.start)} to ${clock(i.end)} on ${channel.name}` +
		(dot(i) ? ', set to record' : '');
</script>

<div class={['ch', { focused, open: menuOpen }]} role="rowheader">
	<a
		{href}
		tabindex="-1"
		title={channel.number != null ? `${channel.number} ${channel.name}` : channel.name}
		oncontextmenu={(e) => {
			e.preventDefault();
			onmenu();
		}}
	>
		<ChannelMark {channel} />
	</a>
	<div class="more">
		<button
			tabindex="-1"
			aria-label="More for {channel.name}"
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			onclick={onmenu}
		>
			<Ellipsis size={17} />
		</button>
		{#if menuOpen}{@render menu()}{/if}
	</div>
</div>
{#each cells as i (i.start)}
	{const air = $derived(airState(i, now))}
	{const width = $derived(widthOf(i))}
	{const face = $derived(faceOf(i))}
	{const picked = $derived(pickedAt !== null && i.start <= pickedAt && i.end > pickedAt)}
	<button
		class={['cell', air, { picked, dim: !isKind(i, kind) }]}
		id="cell-{row}-{i.start}"
		tabindex="-1"
		style="{tintVars(face.tint)};left:{x(i.start)}px;width:{width}px;--done:{air === 'live'
			? ((now - i.start) / (i.end - i.start)) * 100
			: 0}%"
		role="gridcell"
		aria-label={label(i)}
		title={width < 120 ? label(i) : undefined}
		data-row={row}
		data-at={air === 'live' ? now : i.start}
		onclick={(e) => onpick(i, e)}
	>
		{#if width >= TEXT_FROM}
			<span
				class={['in', { follow: follow(i) }]}
				style:max-width={follow(i) ? `${room(i, width)}px` : null}
			>
				{#if face.image && width > ART_FROM}
					<img src={face.image} alt="" loading="lazy" decoding="async" />
				{/if}
				<span class={['tx', { tight: width < 90 }]}>
					<b>
						{#if dot(i)}<span class="rec"></span>{/if}
						{#if i.shows.some((s) => follows.has(s.title))}
							<Star size={14} fill="currentColor" aria-label="Following" />
						{/if}
						{bundleTitle(i.shows)}
					</b>
					<small>
						{clock(i.start)}{isBundle(i)
							? ` · ${i.shows.length} short shows`
							: i.shows[0].subtitle
								? ` · ${i.shows[0].subtitle}`
								: ''}
					</small>
				</span>
			</span>
		{/if}
	</button>
{/each}
{#if bare}
	<a
		class={['cell none', { dim: !!kind }]}
		href={watchChannelHref(channel.source, channel.id)}
		tabindex="-1"
		style="left:{x(w.from)}px;width:{x(w.to) - x(w.from)}px"
		data-row={row}
		data-at={now}
	>
		<span class="in follow">
			<span class="tx"><b>No listings</b><small>Watch live</small></span>
		</span>
	</a>
{/if}

<style>
	.ch {
		position: sticky;
		left: 0;
		z-index: 3;
		flex: none;
		width: var(--ch-w);
		height: 100%;
		background: var(--bg);
	}
	/* Programmes fade out as they pass under the channel, so there is no hard edge. */
	.ch::after {
		content: '';
		position: absolute;
		left: 100%;
		top: -3px;
		bottom: -3px;
		width: 56px;
		pointer-events: none;
		background: var(--edge-fade);
	}
	.ch a {
		--mark-h: 32px;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		padding: 0 22px 0 var(--gutter);
		text-align: center;
	}
	.focused {
		box-shadow: inset 3px 0 var(--action);
	}
	.more {
		position: absolute;
		right: -2px;
		top: 50%;
		margin-top: -16px;
		z-index: 1;
	}
	.more > button {
		display: grid;
		place-items: center;
		width: 28px;
		height: 32px;
		border-radius: var(--pill);
		color: var(--text-lo);
	}
	.more > button:hover {
		background: var(--elev2);
		color: var(--text-hi);
	}
	@media (hover: hover) {
		.more > button {
			opacity: 0;
		}
		.ch:hover button,
		.open button {
			opacity: 1;
		}
	}
	@media (hover: none) {
		.ch a {
			padding-right: 32px;
		}
	}
	.cell {
		position: absolute;
		top: 0;
		bottom: 0;
		border-radius: 10px;
		background: hsl(var(--h) var(--s) var(--tint-idle));
		text-align: left;
		/* clip, not hidden: hidden would make the cell the scroller its sticky title sticks to. */
		overflow: clip;
	}
	.live {
		background: linear-gradient(
			90deg,
			hsl(var(--h) var(--s) var(--tint-done)) var(--done),
			hsl(var(--h) var(--s) var(--tint-live)) var(--done)
		);
	}
	.past {
		opacity: 0.45;
	}
	.none {
		border: 1px dashed var(--elev3);
		background: none;
	}
	.dim {
		opacity: 0.16;
	}
	.picked {
		z-index: 2;
		opacity: 1;
		background: hsl(var(--h) var(--s) var(--tint-picked));
	}
	.picked::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 3px solid var(--text-hi);
		border-radius: inherit;
	}
	.in {
		display: flex;
		align-items: center;
		width: fit-content;
		max-width: 100%;
		height: 100%;
	}
	.follow {
		position: sticky;
		left: calc(var(--ch-w) + 28px);
	}
	/* Clear of the now line, which the guide opens with 108px in. */
	.none .follow {
		left: calc(var(--ch-w) + 104px);
	}
	img {
		flex: none;
		height: 100%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
	}
	.cell:not(.live, .picked) img {
		opacity: var(--idle-art);
	}
	.tx {
		min-width: 0;
		padding: 0 14px;
	}
	.tight {
		padding: 0 6px;
	}
	b,
	small {
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	b {
		font-size: 14.5px;
		font-weight: 600;
	}
	b :global(svg) {
		display: inline;
		margin-right: 3px;
		vertical-align: -1px;
		color: var(--acc-home);
	}
	small {
		color: var(--on-tint);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.rec {
		display: inline-block;
		width: 9px;
		height: 9px;
		margin-right: 6px;
		border-radius: 50%;
		background: var(--err);
	}
</style>
