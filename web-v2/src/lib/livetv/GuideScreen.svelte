<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { onDestroy, untrack, type Snippet } from 'svelte';
	import { shell } from '#lib/state/shell.svelte.js';
	import { faceOf, isBundle, itemAt, itemsOf, type GuideItem } from './bundle.js';
	import { favTarget, type Fav } from './favs.js';
	import type { Spot } from './focus.js';
	import { follows } from './follows.svelte.js';
	import GuideGrid from './GuideGrid.svelte';
	import type { GuideChannel } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';
	import { KINDS, type Kind } from './kinds.js';
	import Stage from './Stage.svelte';
	import { dayAnchor, dayId, dayOptions, jumps } from './view.js';

	/** The guide on a wide screen: the programme pointed at on top, the time grid under it. */
	let {
		store,
		now,
		day,
		favs,
		kind,
		focus,
		filter,
		notice,
		channelHref,
		menu,
		onkind,
		onday,
		onfilter,
		onopen,
		onmanage,
		onchanged
	}: {
		store: GuideStore;
		now: number;
		day: string | null;
		favs: Fav[];
		kind: Kind;
		focus: string | null;
		/** What the channels are narrowed to, for the button that changes it; null hides it. */
		filter: string | null;
		notice: Snippet;
		channelHref: (c: GuideChannel) => string;
		menu: Snippet<[GuideChannel, () => void]>;
		onkind: (k: Kind) => void;
		onday: (id: string) => void;
		onfilter: () => void;
		onopen: (item: GuideItem, c: GuideChannel) => void;
		onmanage: () => void;
		onchanged: () => void;
	} = $props();

	onDestroy(shell.runArtUnderBar());

	let grid = $state<GuideGrid>();
	let spot = $state.raw<Spot>(
		untrack(() => ({
			row: Math.max(0, focus ? store.indexOf(focus) : 0),
			at: dayAnchor(day, now)
		}))
	);
	const days = $derived(dayOptions(now));

	const shown = $derived.by(() => {
		const fav = 'fav' in spot ? favs[spot.fav] : undefined;
		if (fav) {
			const bare = favTarget(fav);
			const channel = store.channelAt(store.indexOf(fav.channel.id));
			// The listing says more than the card: a description, and whether it is set to record.
			const listed = channel && store.programmes(channel.id).find((p) => p.id === fav.programme.id);
			return {
				item: listed ? { ...bare.item, shows: [listed] } : bare.item,
				channel: channel ?? bare.channel
			};
		}
		const row = 'row' in spot ? spot.row : 0;
		const channel = store.channelAt(row) ?? store.channelAt(0);
		return channel
			? {
					channel,
					item: itemAt(itemsOf(store.programmes(channel.id)), 'at' in spot ? spot.at : now)
				}
			: null;
	});

	/** A Favs card leads to its place in the guide, or straight to its sheet when it has none here. */
	function openFav(f: Fav) {
		const row = store.indexOf(f.channel.id);
		const { start, end } = f.programme;
		if (row < 0) {
			const { item, channel } = favTarget(f);
			return onopen(item, channel);
		}
		const at = start <= now && end > now ? now : start;
		spot = { row, at };
		grid?.reveal(row, at);
	}

	function toggleFollow() {
		if (shown?.item && !isBundle(shown.item))
			void follows.toggle(faceOf(shown.item).title, 'title');
	}
</script>

{#if shown}
	<Stage
		item={shown.item}
		channel={shown.channel}
		{now}
		onopen={(item) => onopen(item, shown.channel)}
		{onchanged}
	/>
{/if}

<div class="tools" role="toolbar" aria-label="Guide">
	<button onclick={() => grid?.jump(now, true)}>Now</button>
	{#each jumps(now) as j (j.t)}
		<button onclick={() => grid?.jump(j.t, true)}>{j.label}</button>
	{/each}
	<select
		aria-label="Day"
		value={day ?? dayId(now)}
		onchange={(e) => grid?.jump(dayAnchor(e.currentTarget.value, now))}
	>
		{#each days as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
	</select>
	<i></i>
	{#each KINDS as k (k.id)}
		<button aria-pressed={kind === k.id} onclick={() => onkind(k.id)}>{k.label}</button>
	{/each}
	{#if filter !== null}
		<i></i>
		<button class="filter" onclick={onfilter}>
			<SlidersHorizontal size={15} /> <span>{filter}</span>
		</button>
	{/if}
	<span class="pages">
		<button aria-label="Earlier" onclick={() => grid?.page(-1)}><ChevronLeft size={18} /></button>
		<button aria-label="Later" onclick={() => grid?.page(1)}><ChevronRight size={18} /></button>
	</span>
</div>

{@render notice()}
<GuideGrid
	bind:this={grid}
	{store}
	{now}
	start={dayAnchor(day, now)}
	{favs}
	{kind}
	{focus}
	{spot}
	{channelHref}
	{menu}
	onspot={(s) => (spot = s)}
	{onopen}
	onfav={openFav}
	onfollow={toggleFollow}
	{onmanage}
	{onday}
/>

<style>
	.tools {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 2px calc(var(--gutter) - 14px) 8px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tools button,
	select {
		flex: none;
		height: 36px;
		padding: 0 14px;
		border: 0;
		border-radius: var(--pill);
		background: none;
		color: var(--text-md);
		font-size: 14px;
		font-weight: 500;
		white-space: nowrap;
	}
	select {
		field-sizing: content;
		padding: 0 8px 0 10px;
	}
	select option {
		background: var(--elev1);
		color: var(--text-hi);
	}
	.tools button:hover,
	select:hover {
		background: color-mix(in srgb, var(--text-hi) 9%, transparent);
	}
	.tools button[aria-pressed='true'] {
		background: var(--text-hi);
		color: var(--bg);
	}
	i {
		flex: none;
		width: 1px;
		height: 20px;
		margin: 0 8px;
		background: var(--elev3);
	}
	.filter {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.filter span {
		max-width: 180px;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pages {
		display: flex;
		margin-left: auto;
	}
	.tools .pages button {
		display: grid;
		place-items: center;
		width: 36px;
		padding: 0;
	}
</style>
