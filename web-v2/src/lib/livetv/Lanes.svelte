<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { itemsOf, type GuideItem } from './bundle.js';
	import type { GuideChannel } from './guide.js';
	import { BLOCK, blockOf, type GuideStore } from './guideStore.svelte.js';
	import type { Kind } from './kinds.js';
	import Lane from './Lane.svelte';
	import { growRange, lineRange, sameRange, type Range } from './virtual.js';

	/** Channels as swipeable lanes. Scrolls with the page and holds only the lanes on screen, so
	 *  thirty thousand channels cost the same as thirty. */
	let {
		store,
		at,
		now,
		kind = '',
		limit = Infinity,
		focus = null,
		menu,
		onopen
	}: {
		store: GuideStore;
		/** Null follows the clock. */
		at: number | null;
		now: number;
		kind?: Kind;
		/** Show only this many of the store's channels. */
		limit?: number;
		/** A channel to open on. */
		focus?: string | null;
		menu: Snippet<[GuideChannel, () => void]>;
		onopen: (item: GuideItem, c: GuideChannel) => void;
	} = $props();

	const STEP = 2;
	let box = $state<HTMLDivElement>();
	let range = $state.raw<Range>({ from: 0, to: 0 });
	let openMenu = $state<string | null>(null);

	const t = $derived(at ?? now);
	const named = $derived(store.channelAt(0)?.source === 'iptv');
	const pitch = $derived(named ? 74 : 86);
	const count = $derived(Math.min(limit, store.total));
	const lines = $derived(Array.from({ length: range.to - range.from }, (_, i) => range.from + i));

	let frame = 0;
	let settle: ReturnType<typeof setTimeout> | undefined;

	function target(over: number): Range {
		const top = -box!.getBoundingClientRect().top;
		return lineRange(top, top + innerHeight, pitch, count, over);
	}
	function draw() {
		frame = 0;
		if (!box) return;
		const want = target(3);
		const next = growRange(range, want, STEP);
		if (!sameRange(next, range)) range = next;
		if (!sameRange(next, want)) return schedule();
		// Only ask for what the finger came to rest on.
		clearTimeout(settle);
		settle = setTimeout(load, 90);
	}
	const schedule = () => (frame ||= requestAnimationFrame(draw));

	function load() {
		if (!box) return;
		const rows = target(1);
		const b = blockOf(t);
		if (rows.to > rows.from) store.want(rows, { from: (b - 1) * BLOCK, to: (b + 4) * BLOCK });
	}
	function more(i: number) {
		const have = store.stretch(i, t);
		if (have) store.fetch({ from: i, to: i + 1 }, { from: have.to, to: have.to + 2 * BLOCK });
	}

	onMount(() => {
		// Sections above fill in later and push the lanes along without a scroll.
		const ro = new ResizeObserver(schedule);
		ro.observe(document.body);
		const i = focus ? store.indexOf(focus) : -1;
		if (i > 0) scrollBy({ top: box!.getBoundingClientRect().top + i * pitch - innerHeight / 3 });
		return () => {
			ro.disconnect();
			cancelAnimationFrame(frame);
			clearTimeout(settle);
		};
	});
	$effect(() => {
		void [count, pitch, blockOf(t)];
		untrack(schedule);
	});

	const itemsAt = (i: number, c: GuideChannel) => {
		const have = store.stretch(i, t);
		return have
			? itemsOf(store.programmes(c.id)).filter((it) => it.end > have.from && it.start < have.to)
			: [];
	};
</script>

<svelte:window onscroll={schedule} onresize={schedule} />

<div class={['lanes', { named }]} bind:this={box} style:height="{count * pitch}px">
	{#each lines as i (i)}
		{const channel = $derived(store.channelAt(i))}
		<div class="line" style:top="{i * pitch}px" style:height="{pitch - 8}px">
			{#if channel}
				<Lane
					{channel}
					items={itemsAt(i, channel)}
					ready={store.ready(i, t)}
					{at}
					{now}
					{kind}
					menuOpen={openMenu === channel.id}
					onopen={(item) => onopen(item, channel)}
					onmenu={() => (openMenu = openMenu === channel.id ? null : channel.id)}
					onend={() => more(i)}
				>
					{#snippet menu()}{@render menuFor(channel)}{/snippet}
				</Lane>
			{/if}
		</div>
	{/each}
</div>

{#snippet menuFor(channel: GuideChannel)}{@render menu(channel, () => (openMenu = null))}{/snippet}

<style>
	.lanes {
		--who-w: 68px;
		--who-pad: 0 6px 0 12px;
		--mark-w: 44px;
		--mark-h: 34px;
		--mark-fs: 12px;
		position: relative;
		contain: layout style;
	}
	.named {
		--who-w: calc(clamp(96px, 14vw, 190px) + var(--lane-inset, 0px));
		--who-align: flex-start;
		--who-pad: 0 14px 0 var(--lane-inset, 0px);
		--mark-fs: 14px;
	}
	.line {
		position: absolute;
		left: 0;
		right: 0;
	}
	@media (min-width: 700px) {
		.lanes:not(.named) {
			--who-w: 104px;
			--mark-w: 76px;
			--who-pad: 0 14px 0 0;
			--mark-fs: 14px;
		}
	}
</style>
