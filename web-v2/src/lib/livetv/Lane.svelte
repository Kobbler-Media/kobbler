<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { GuideItem } from './bundle.js';
	import ChannelMark from './ChannelMark.svelte';
	import type { GuideChannel } from './guide.js';
	import { isKind, type Kind } from './kinds.js';
	import { cardAt, cardsNear, placeCards } from './lane.js';
	import LaneCard from './LaneCard.svelte';
	import { watchChannelHref } from './links.js';

	/** One channel's programmes as cards end to end. It goes where the time ruler says, and can be
	 *  swiped along by itself. */
	let {
		channel,
		items,
		ready,
		at,
		now,
		kind,
		menuOpen,
		onopen,
		onmenu,
		onend,
		menu
	}: {
		channel: GuideChannel;
		items: GuideItem[];
		/** The programmes for `at` have arrived. */
		ready: boolean;
		/** Null follows the clock. */
		at: number | null;
		now: number;
		kind: Kind;
		menuOpen: boolean;
		onopen: (item: GuideItem) => void;
		onmenu: () => void;
		/** Swiped to where the listings that have arrived run out. */
		onend: () => void;
		menu: Snippet;
	} = $props();

	/** Cards are mounted a step at a time, so a swipe does not redraw on every frame. */
	const STEP = 240;
	const AHEAD = 480;
	let strip = $state<HTMLDivElement>();
	let width = $state(0);
	let near = $state(0);
	/** Where a finger left the lane: a card and how far into it. Null while it follows the ruler. */
	let held: { start: number; dx: number } | null = null;
	let put = -1;
	let last: number | null | undefined;

	const cards = $derived(placeCards(items, now));
	const end = $derived(
		cards.length ? cards[cards.length - 1].left + cards[cards.length - 1].width : 0
	);
	const shown = $derived(cardsNear(cards, near - AHEAD, near + width + AHEAD));

	$effect(() => {
		const [t, list] = [at ?? now, cards];
		void width;
		untrack(() => {
			if (!strip || !list.length) return;
			if (at !== last) held = null;
			last = at;
			const mine = held && list.find((c) => c.item.end > held!.start);
			const left = mine ? mine.left + held!.dx : (cardAt(list, t)?.left ?? 0);
			if (Math.abs(strip.scrollLeft - left) > 1) strip.scrollLeft = left;
			put = left;
			near = Math.floor(left / STEP) * STEP;
		});
	});

	function onscroll() {
		if (!strip) return;
		const x = strip.scrollLeft;
		const step = Math.floor(x / STEP) * STEP;
		if (step !== near) near = step;
		if (Math.abs(x - put) <= 1) return;
		put = -1;
		const card = cards.find((c) => c.left + c.width > x);
		held = card ? { start: card.item.start, dx: x - card.left } : null;
		if (x + width * 2 > end) onend();
	}
</script>

<div class="lane">
	<div class="who">
		<button
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			aria-label="Actions for {channel.name}"
			onclick={onmenu}
		>
			<ChannelMark {channel} />
		</button>
		{#if menuOpen}{@render menu()}{/if}
	</div>
	<div class="strip" bind:this={strip} bind:clientWidth={width} {onscroll}>
		{#if cards.length}
			<!-- Room after the last card, so that it too can come to rest at the left. -->
			<div class="track" style:width="{end + Math.max(0, width - 128)}px">
				{#each shown as c (c.item.start)}
					<LaneCard card={c} {now} dim={!isKind(c.item, kind)} onclick={() => onopen(c.item)} />
				{/each}
			</div>
		{:else if ready}
			<a class="none" href={watchChannelHref(channel.source, channel.id)}>
				<b>No listings</b><small>Watch live</small>
			</a>
		{/if}
	</div>
</div>

<style>
	.lane {
		display: flex;
		height: 100%;
	}
	.who {
		position: relative;
		flex: none;
		width: var(--who-w);
	}
	.who > button {
		display: flex;
		align-items: center;
		justify-content: var(--who-align, center);
		width: 100%;
		height: 100%;
		padding: var(--who-pad);
		text-align: left;
	}
	.strip {
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		overflow-y: hidden;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
		border-radius: 12px 0 0 12px;
	}
	.track {
		position: relative;
		height: 100%;
		contain: layout style;
	}
	.none {
		display: flex;
		flex-direction: column;
		justify-content: center;
		width: min(300px, 100%);
		height: 100%;
		padding: 0 12px;
		border: 1px dashed var(--elev3);
		border-radius: 12px;
	}
	b {
		font-size: 14.5px;
		font-weight: 600;
	}
	small {
		color: var(--on-tint);
		font-size: 13px;
	}
	@media (min-width: 700px) {
		.strip {
			border-radius: 12px;
		}
	}
</style>
