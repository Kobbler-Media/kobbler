<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Star from '@lucide/svelte/icons/star';
	import { untrack, type Snippet } from 'svelte';
	import type { GuideItem } from './bundle.js';
	import { favTarget, type Fav } from './favs.js';
	import FavStrip from './FavStrip.svelte';
	import { clock, type GuideChannel } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';
	import type { Kind } from './kinds.js';
	import Lanes from './Lanes.svelte';
	import { dayPart } from './ruler.js';
	import TimeRuler from './TimeRuler.svelte';
	import { dayAnchor, dayId, guideSpan } from './view.js';

	/** The guide on a phone: no time grid. The ruler moves every channel, and each also swipes alone. */
	let {
		store,
		now,
		day,
		favs,
		kind,
		focus,
		filtered,
		notice,
		menu,
		onday,
		onsearch,
		onfilter,
		onopen,
		onmanage
	}: {
		store: GuideStore;
		now: number;
		day: string | null;
		favs: Fav[];
		kind: Kind;
		focus: string | null;
		filtered: boolean;
		notice: Snippet;
		menu: Snippet<[GuideChannel, () => void]>;
		onday: (id: string) => void;
		onsearch: () => void;
		onfilter: () => void;
		onopen: (item: GuideItem, c: GuideChannel) => void;
		onmanage: () => void;
	} = $props();

	const span = untrack(() => guideSpan(now));
	const opened = untrack(() => dayAnchor(day, now));
	let at = $state<number | null>(untrack(() => (opened === now ? null : opened)));
	let ruler = $state<TimeRuler>();
	const t = $derived(at ?? now);

	export function jump(to: number) {
		ruler?.go(to);
	}
	function move(next: number | null) {
		const before = dayId(t);
		at = next;
		const after = dayId(next ?? now);
		if (after !== before) onday(after);
	}
	function openFav(f: Fav) {
		const { item, channel } = favTarget(f);
		onopen(item, store.channelAt(store.indexOf(channel.id)) ?? channel);
	}
</script>

<div class="when">
	<div class="title">
		<h2>{at === null ? 'On now' : clock(at)}</h2>
		<span class="part">{dayPart(t, now)}</span>
		{#if at !== null}
			<button class="btn btn-quiet btn-sm" aria-label="Back to now" onclick={() => ruler?.go(now)}>
				Now
			</button>
		{/if}
		<button class="icon-btn" aria-label="Search" onclick={onsearch}><Search size={19} /></button>
		<button
			class={['icon-btn filter', { filtered }]}
			aria-label={filtered ? 'Filter, on' : 'Filter'}
			onclick={onfilter}
		>
			<SlidersHorizontal size={19} />
		</button>
	</div>
	<TimeRuler bind:this={ruler} {at} {now} {span} onmove={move} />
</div>
{@render notice()}
{#if favs.length}
	<div class="favs">
		<button aria-label="What you follow" onclick={onmanage}>
			<Star size={21} fill="currentColor" />
		</button>
		<FavStrip {favs} {now} onopen={openFav} />
	</div>
{/if}
<div class="channels">
	<Lanes {store} {at} {now} {kind} {focus} {menu} {onopen} />
</div>

<style>
	.when {
		position: sticky;
		top: var(--topbar-now, var(--topbar-h));
		z-index: 6;
		background: var(--bg);
		transition: top 0.22s var(--ease);
	}
	.title {
		display: flex;
		align-items: center;
		height: 48px;
		padding: 0 6px 0 16px;
	}
	h2 {
		margin-right: 12px;
		font-size: 28px;
		font-weight: 700;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.part {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--text-lo);
		font-size: 14px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.icon-btn {
		flex: none;
		width: 40px;
	}
	.filter {
		position: relative;
	}
	.filtered::after {
		content: '';
		position: absolute;
		top: 9px;
		right: 6px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--action);
	}
	.channels {
		--lane-inset: 16px;
	}
	.favs {
		display: flex;
		height: 78px;
		margin: 4px 0 18px;
	}
	.favs > button {
		flex: none;
		display: grid;
		place-items: center;
		width: 68px;
		color: var(--acc-home);
	}
</style>
