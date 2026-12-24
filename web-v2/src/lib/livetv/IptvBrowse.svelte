<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { getIptvEvents, type IptvEvent } from '#lib/api/iptv.js';
	import type { LivetvFollowAiring } from '#lib/api/types.js';
	import AlwaysOnWall from './AlwaysOnWall.svelte';
	import type { GuideItem } from './bundle.js';
	import CatchUpRail from './CatchUpRail.svelte';
	import EventCard from './EventCard.svelte';
	import EventSheet from './EventSheet.svelte';
	import { findEvents } from './events.js';
	import { airingProgramme } from './favs.js';
	import FollowingRow from './FollowingRow.svelte';
	import GroupList from './GroupList.svelte';
	import type { ChannelGroup } from './groups.js';
	import { bareChannel, type GuideChannel } from './guide.js';
	import Lanes from './Lanes.svelte';
	import type { LiveData } from './loadLive.js';
	import SearchResults from './SearchResults.svelte';

	/** What IPTV has on, sorted by what a channel really is and not by its number. */
	let {
		live,
		q,
		group,
		groups,
		now,
		wide,
		menu,
		onsearch,
		ongroup,
		onpin,
		onfilter,
		onopen,
		onmanage
	}: {
		live: LiveData;
		q: string;
		group: string;
		groups: ChannelGroup[];
		now: number;
		/** Room for the groups beside the channels. */
		wide: boolean;
		menu: Snippet<[GuideChannel, () => void]>;
		onsearch: (text: string, wait?: number) => void;
		ongroup: (value: string) => void;
		onpin: (g: ChannelGroup) => void;
		onfilter: () => void;
		onopen: (item: GuideItem, c: GuideChannel) => void;
		onmanage: () => void;
	} = $props();

	const EVENT_HOURS = 30;
	const REFRESH_MS = 300_000;
	let query = $derived(q);
	let events = $state.raw<IptvEvent[]>([]);
	let failed = $state(false);
	let streams = $state.raw<IptvEvent | null>(null);
	let alwaysOn = $state(0);
	const found = $derived(findEvents(events, q));
	const label = $derived(groups.find((g) => g.value === group)?.label ?? 'All channels');

	async function load() {
		try {
			events = (await getIptvEvents(EVENT_HOURS)).events;
			failed = false;
		} catch {
			failed = true;
		}
	}
	onMount(() => {
		void load();
		const again = setInterval(load, REFRESH_MS);
		return () => clearInterval(again);
	});
	$effect(() => {
		void q;
		untrack(() => (alwaysOn = 0));
	});

	function openAiring(a: LivetvFollowAiring) {
		const p = airingProgramme(a);
		onopen(
			{ start: p.start, end: p.end, shows: [p] },
			bareChannel('iptv', a.channel.id, a.channel.name, a.channel.logo_url)
		);
	}
</script>

<div class="browse">
	<form
		role="search"
		onsubmit={(e) => {
			e.preventDefault();
			onsearch(query, 0);
		}}
	>
		<Search size={18} aria-hidden="true" />
		<input
			type="search"
			placeholder="Search a team, show or channel"
			aria-label="Search IPTV"
			bind:value={query}
			oninput={() => onsearch(query)}
		/>
	</form>

	{#if !group}
		{#if !q}
			<FollowingRow
				{events}
				{now}
				onstreams={(e) => (streams = e)}
				onairing={openAiring}
				{onmanage}
			/>
		{/if}
		{#if failed && !events.length}
			<p class="muted failed" role="status">
				Could not load live events.
				<button class="btn btn-quiet btn-sm" onclick={load}>Try again</button>
			</p>
		{:else if found.length}
			<section>
				<h2>Live events</h2>
				<p class="sub">One card per match, however many streams carry it.</p>
				<div class="events">
					{#each found as e (e.key)}
						<EventCard event={e} {now} onstreams={() => (streams = e)} />
					{/each}
				</div>
			</section>
		{/if}
	{/if}

	{#if live.hits}
		{#key q}
			<AlwaysOnWall {q} onfound={(n) => (alwaysOn = n)} />
			<SearchResults
				{q}
				store={live.store}
				hits={live.hits}
				{now}
				others={found.length > 0 || alwaysOn > 0}
				{menu}
				{onopen}
			/>
		{/key}
	{:else}
		{#if live.yours}
			<section>
				<h2>Your channels</h2>
				<p class="sub">Favourites first, then what you watched lately.</p>
				{#key live.yours}<Lanes store={live.yours} at={null} {now} {menu} {onopen} />{/key}
			</section>
		{/if}
		{#if !group}
			<CatchUpRail {now} />
			<AlwaysOnWall />
		{/if}
		<section>
			<div class="head">
				<h2>{label}</h2>
				{#if group}
					<button class="btn btn-quiet btn-sm" onclick={() => ongroup('')}>Show everything</button>
				{/if}
				{#if !wide && groups.length}
					<button class="btn btn-quiet btn-sm" onclick={onfilter}>
						<SlidersHorizontal size={15} /> Groups
					</button>
				{/if}
			</div>
			<p class="sub">{live.store.total.toLocaleString('en-GB')} channels</p>
			<div class={{ column: wide && groups.length }}>
				{#if wide && groups.length}
					<aside>
						<GroupList {groups} current={group} noun="groups" onpick={ongroup} {onpin} />
					</aside>
				{/if}
				{#if live.store.total}
					{#key live.store}<Lanes store={live.store} at={null} {now} {menu} {onopen} />{/key}
				{:else}
					<p class="muted">No channels here.</p>
				{/if}
			</div>
		</section>
	{/if}
</div>

{#if streams}
	<EventSheet event={streams} {now} onClose={() => (streams = null)} />
{/if}

<style>
	.browse {
		padding: 6px var(--gutter) 0;
	}
	form {
		position: relative;
		display: flex;
		align-items: center;
	}
	form :global(svg) {
		position: absolute;
		left: 20px;
		color: var(--text-lo);
		pointer-events: none;
	}
	input {
		width: 100%;
		height: 52px;
		padding: 0 20px 0 50px;
		border: 0;
		border-radius: var(--pill);
		background: var(--elev2);
		color: var(--text-hi);
		font-size: 16px;
	}
	input::placeholder {
		color: var(--text-lo);
		opacity: 1;
	}
	input:focus-visible {
		border-radius: var(--pill);
	}
	.browse :global(section) {
		margin-top: 30px;
	}
	.browse :global(section h2) {
		font-size: 24px;
		font-weight: 700;
	}
	.browse :global(.sub) {
		margin: 4px 0 14px;
		color: var(--text-lo);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.head h2 {
		overflow-wrap: anywhere;
	}
	.failed {
		margin-top: 20px;
	}
	.events {
		display: flex;
		gap: 10px;
		margin-inline: calc(-1 * var(--gutter));
		padding-inline: var(--gutter);
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	.column {
		display: grid;
		grid-template-columns: 232px minmax(0, 1fr);
		gap: 28px;
		align-items: start;
	}
	aside {
		position: sticky;
		top: var(--topbar-h);
		max-height: calc(100dvh - var(--topbar-h));
		overflow-y: auto;
		overscroll-behavior: contain;
		padding-bottom: 24px;
		margin-left: -12px;
		scrollbar-width: thin;
	}
</style>
