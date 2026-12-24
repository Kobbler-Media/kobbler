<script lang="ts">
	import { goto, invalidateAll, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { Menu, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { IptvEvent } from '#lib/api/iptv.js';
	import type { LivetvOnNow } from '#lib/api/types.js';
	import { liveActions } from '#lib/livetv/actions.js';
	import type { GuideItem } from '#lib/livetv/bundle.js';
	import ChannelMenu from '#lib/livetv/ChannelMenu.svelte';
	import EventSheet from '#lib/livetv/EventSheet.svelte';
	import { pickFavs } from '#lib/livetv/favs.js';
	import FilterSheet from '#lib/livetv/FilterSheet.svelte';
	import { follows } from '#lib/livetv/follows.svelte.js';
	import FollowsDialog from '#lib/livetv/FollowsDialog.svelte';
	import type { ChannelGroup } from '#lib/livetv/groups.js';
	import { fromEntry, type GuideChannel, type GuideProgramme } from '#lib/livetv/guide.js';
	import { blockOf } from '#lib/livetv/guideStore.svelte.js';
	import GuideScreen from '#lib/livetv/GuideScreen.svelte';
	import IptvBrowse from '#lib/livetv/IptvBrowse.svelte';
	import { readKind, type Kind } from '#lib/livetv/kinds.js';
	import { watchChannelHref } from '#lib/livetv/links.js';
	import LiveColours from '#lib/livetv/LiveColours.svelte';
	import LiveHeader from '#lib/livetv/LiveHeader.svelte';
	import { loadIptvGroups } from '#lib/livetv/loadLive.js';
	import PhoneGuide from '#lib/livetv/PhoneGuide.svelte';
	import ProgrammeSheet from '#lib/livetv/ProgrammeSheet.svelte';
	import { toggleRecording } from '#lib/livetv/record.js';
	import RenameChannelDialog from '#lib/livetv/RenameChannelDialog.svelte';
	import SearchResults from '#lib/livetv/SearchResults.svelte';
	import TunerNotice from '#lib/livetv/TunerNotice.svelte';
	import { dayAnchor, dayId, dayOptions, readView } from '#lib/livetv/view.js';
	import { link, route } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';

	let { data } = $props();
	let now = $state(Date.now());
	let width = $state(innerWidth);
	const phone = $derived(width < 700);

	const params = $derived(page.url.searchParams);
	const focus = $derived(params.get('channel'));
	const live = $derived(data.live);
	const store = $derived(live?.store);
	const { group, q } = $derived(data.query);
	const view = $derived(live && readView(params.get('view'), live.source, focus));
	// Like the day, the kind is written without a navigation, which leaves `page.url` as it was.
	let kind = $derived(readKind(params.get('kind')));

	// Scrolling the guide renames the day without a navigation, so the address is written here.
	let day = $state(untrack(() => params.get('day')));
	let phoneGuide = $state<PhoneGuide>();

	let groups = $state.raw<ChannelGroup[]>([]);
	$effect(() => {
		let current = true;
		live?.groups.then(
			(g) => current && (groups = g),
			() => current && (groups = [])
		);
		return () => (current = false);
	});
	const noun = $derived(live?.source === 'iptv' ? 'groups' : 'networks');
	const groupLabel = $derived(groups.find((g) => g.value === group)?.label);
	let favouriteIds = $derived(new Set(live?.favouriteIds));

	let onNow = $state.raw<LivetvOnNow | null>(null);
	const favs = $derived(live?.source === 'tuner' ? pickFavs(follows.airings, onNow, now) : []);

	let selected = $state.raw<{ item: GuideItem; c: GuideChannel } | null>(null);
	let renaming = $state<GuideChannel | null>(null);
	let sheet = $state(false);
	let menuOpen = $state(false);
	let managing = $state(false);
	let streams = $state.raw<IptvEvent | null>(null);
	let searching = $state(false);
	let query = $derived(q);

	function go(patch: Record<string, string | undefined>, replace = false) {
		const next: Record<string, string | undefined> = {
			source: live?.source,
			view: params.get('view') ?? undefined,
			group: group || undefined,
			lang: data.query.allLanguages ? 'all' : undefined,
			q: q || undefined,
			kind: kind || undefined,
			day: day ?? undefined,
			...patch
		};
		void goto(link('/livetv', next), { reset: false, replace });
	}

	let typing: ReturnType<typeof setTimeout> | undefined;
	function search(text: string, wait = 250) {
		clearTimeout(typing);
		typing = setTimeout(() => {
			if (text.trim() !== q) go({ q: text.trim() || undefined }, !!q);
		}, wait);
	}
	function stopSearching() {
		searching = false;
		query = '';
		search('', 0);
	}

	function writeParam(key: 'day' | 'kind', value: string | null) {
		const url = new URL(location.href);
		if (value) url.searchParams.set(key, value);
		else url.searchParams.delete(key);
		void replaceState(url, page.state);
	}
	function showDay(id: string) {
		day = id === dayId(now) ? null : id;
		writeParam('day', day);
	}
	function showKind(k: Kind) {
		kind = k;
		writeParam('kind', k || null);
	}

	async function loadOnNow() {
		if (live?.source !== 'tuner') return;
		try {
			onNow = await api.getLivetvOnNow();
		} catch {
			// Suggestions only fill the Favs row out; without them it is shorter.
		}
	}
	function refresh() {
		store?.refresh();
		live?.yours?.refresh();
		void loadOnNow();
	}
	function reread() {
		refresh();
		void follows.load();
	}
	const opened = Date.now();
	const tick = setInterval(() => {
		now = Date.now();
		// Your channels were read with the page, so they need a new one once the hours move on.
		if (blockOf(now) !== blockOf(opened) && live?.yours) void invalidateAll();
	}, 30_000);
	const again = setInterval(() => void follows.load(), 300_000);
	$effect(() => {
		void live?.source;
		untrack(() => void loadOnNow());
	});
	onMount(() => {
		void follows.load();
		onDebounced('livetv_guide_synced', reread);
		onDebounced('livetv_recording_updated', refresh);
	});
	onDestroy(() => {
		clearInterval(tick);
		clearInterval(again);
		clearTimeout(typing);
		off('livetv_guide_synced', reread);
		off('livetv_recording_updated', refresh);
	});

	async function pin(g: ChannelGroup) {
		try {
			if (g.pinned) await api.removeIptvFavouriteGroup(g.id);
			else await api.addIptvFavouriteGroup(g.id);
			groups = await loadIptvGroups(data.query.allLanguages);
		} catch (e) {
			toasts.error(`Could not pin ${g.label}`, e);
		}
	}

	/** A folded row stands for several antenna channels, and they are curated together. */
	const curate = (c: GuideChannel, patch: { favourite?: boolean; enabled?: boolean }) =>
		Promise.all([c.id, ...c.alternates].map((id) => api.updateLivetvChannel(id, patch)));

	async function favourite(c: GuideChannel) {
		const on = favouriteIds.has(c.id);
		try {
			if (c.source === 'tuner') await curate(c, { favourite: !on });
			else if (on) await api.removeIptvFavourite(c.id);
			else await api.addIptvFavourite(c.id);
			await invalidateAll();
		} catch (e) {
			toasts.error(`Could not update ${c.name}`, e);
		}
	}

	async function hide(c: GuideChannel) {
		try {
			if (c.source === 'tuner') await curate(c, { enabled: false });
			else await api.updateIptvChannel(c.id, { enabled: false });
			toasts.show(`${c.name} is hidden`);
			await invalidateAll();
		} catch (e) {
			toasts.error(`Could not hide ${c.name}`, e);
		}
	}

	async function record(p: GuideProgramme, c: GuideChannel) {
		if (await toggleRecording(p, c)) refresh();
	}

	const actions = $derived(
		live
			? liveActions({
					source: live.source,
					canManage: auth.canManage,
					isAdmin: auth.isAdmin,
					allLanguages: data.query.allLanguages,
					onfollows: () => (managing = true),
					onlanguages: () => go({ lang: data.query.allLanguages ? undefined : 'all' })
				})
			: []
	);
	const channelHref = (c: GuideChannel) =>
		c.source === 'iptv'
			? route('/livetv/iptv/[id]', { id: c.id })
			: watchChannelHref('tuner', c.id);
	const programmesOf = (id: string) => {
		const listed = store?.programmes(id) ?? [];
		return listed.length ? listed : (live?.yours?.programmes(id) ?? []);
	};

	// Keep the open sheet in step with reloaded guide data (a new recording flag, say).
	const shown = $derived.by(() => {
		if (!selected) return null;
		const { item, c } = selected;
		const fresh = programmesOf(c.id);
		const shows = item.shows.map((s) => fresh.find((p) => p.id === s.id) ?? s);
		return { c, item: { ...item, shows } };
	});

	/** A card outside the listings on screen (Favs, a search) knows its times but not its story. */
	async function open(item: GuideItem, c: GuideChannel) {
		selected = { item, c };
		const [p] = item.shows;
		if (c.source !== 'tuner' || item.shows.length > 1 || programmesOf(c.id).includes(p)) return;
		try {
			const full = fromEntry(await api.getLivetvGuideEntry(p.id));
			if (selected?.item === item) selected = { item: { ...item, shows: [full] }, c };
		} catch {
			// The card's own facts are already on screen.
		}
	}
</script>

<svelte:head>
	<title>{view === 'browse' ? 'IPTV' : 'Guide'} · Live TV · kobbler</title>
</svelte:head>
<svelte:window bind:innerWidth={width} />

{#snippet searchBox()}
	<form
		class="search"
		role="search"
		onsubmit={(e) => {
			e.preventDefault();
			search(query, 0);
		}}
	>
		<Search size={17} aria-hidden="true" />
		<!-- svelte-ignore a11y_autofocus -->
		<input
			class="input"
			type="search"
			placeholder="Search the guide"
			aria-label="Search channels and programmes"
			autofocus={phone}
			bind:value={query}
			oninput={() => search(query)}
		/>
	</form>
{/snippet}

{#snippet notice()}
	{#if live?.source === 'tuner' && onNow?.tuner_notice}
		<TunerNotice notice={onNow.tuner_notice} onchanged={refresh} />
	{/if}
{/snippet}

<LiveColours>
	<div class={['live', { fill: view === 'guide' && !phone && !q && !!store?.total }]}>
		{#if phone && view === 'guide' && (searching || q)}
			<div class="search-row">
				{@render searchBox()}
				<button class="icon-btn" aria-label="Close search" onclick={stopSearching}>
					<X size={20} />
				</button>
			</div>
		{:else}
			<LiveHeader
				title="Live TV"
				current={view}
				source={live?.source}
				both={data.has.tuner && data.has.iptv}
				{group}
				onsource={(source) =>
					go({ source, group: undefined, q: undefined, view: undefined, kind: undefined })}
			>
				{#snippet tools()}
					{#if live && !(phone && view === 'guide')}
						{#if view === 'guide'}{@render searchBox()}{/if}
						<div class="more">
							<button
								class={['icon-btn', { ringed: view === 'guide' }]}
								aria-label="More actions"
								aria-haspopup="menu"
								aria-expanded={menuOpen}
								onclick={() => (menuOpen = !menuOpen)}
							>
								<Ellipsis size={20} />
							</button>
							<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="More actions">
								{#each actions as a (a.label)}
									{#if a.href}<a role="menuitem" href={a.href}>{a.label}</a>
									{:else}<button role="menuitem" onclick={a.run}>{a.label}</button>{/if}
								{/each}
							</Menu>
						</div>
					{/if}
				{/snippet}
			</LiveHeader>
		{/if}

		{#if store?.failed || live?.yours?.failed}
			<p class="failed" role="status">
				Some of the guide did not load.
				<button class="btn btn-quiet btn-sm" onclick={refresh}>Try again</button>
			</p>
		{/if}

		{#if !live || !store}
			<div class="empty">
				<h2>No channels yet</h2>
				<p>
					{#if auth.isAdmin}
						Add an IPTV provider or an HDHomeRun tuner in
						<a href={route('/settings/[group]', { group: 'livetv' })}>Settings</a> and the guide fills
						in after the first sync.
					{:else}
						Ask an admin to add an IPTV provider or an antenna tuner.
					{/if}
				</p>
			</div>
		{:else if view === 'browse'}
			<IptvBrowse
				{live}
				{q}
				{group}
				{groups}
				{now}
				wide={width >= 1100}
				menu={channelMenu}
				onsearch={search}
				ongroup={(v) => go({ group: v || undefined })}
				onpin={pin}
				onfilter={() => (sheet = true)}
				onopen={open}
				onstreams={(e) => (streams = e)}
				onmanage={() => (managing = true)}
			/>
		{:else if live.hits}
			<div class="body">
				{#key q}
					<SearchResults {q} {store} hits={live.hits} {now} menu={channelMenu} onopen={open} />
				{/key}
			</div>
		{:else if !store.total}
			<div class="empty">
				<h2>No channels here</h2>
				<button class="btn btn-ghost" onclick={() => go({ group: undefined })}>
					Show all channels
				</button>
			</div>
		{:else if phone}
			{#key store}
				<PhoneGuide
					bind:this={phoneGuide}
					{store}
					{now}
					{day}
					{favs}
					{kind}
					{focus}
					filtered={!!group || !!kind}
					{notice}
					menu={channelMenu}
					onday={showDay}
					onsearch={() => (searching = true)}
					onfilter={() => (sheet = true)}
					onopen={open}
					onmanage={() => (managing = true)}
				/>
			{/key}
		{:else}
			{#key store}
				<GuideScreen
					{store}
					{now}
					{day}
					{favs}
					{kind}
					{focus}
					filter={groups.length ? (groupLabel ?? `All ${noun}`) : null}
					{notice}
					{channelHref}
					menu={channelMenu}
					onkind={showKind}
					onday={showDay}
					onfilter={() => (sheet = true)}
					onopen={open}
					onmanage={() => (managing = true)}
					onchanged={refresh}
				/>
			{/key}
		{/if}
	</div>
</LiveColours>

{#snippet channelMenu(c: GuideChannel, close: () => void)}
	<ChannelMenu
		channel={c}
		programmes={programmesOf(c.id)}
		{now}
		favourite={favouriteIds.has(c.id)}
		onClose={close}
		onfavourite={() => favourite(c)}
		onrecord={(p) => record(p, c)}
		onrename={() => (renaming = c)}
		onhide={() => hide(c)}
	/>
{/snippet}

{#if sheet}
	<FilterSheet
		days={phone && view === 'guide' ? dayOptions(now) : null}
		day={day ?? dayId(now)}
		{kind}
		{groups}
		{group}
		{noun}
		actions={phone && view === 'guide' ? actions : []}
		onday={(id) => {
			sheet = false;
			phoneGuide?.jump(dayAnchor(id, now));
		}}
		onkind={(k) => {
			sheet = false;
			showKind(k);
		}}
		ongroup={(v) => {
			sheet = false;
			go({ group: v || undefined });
		}}
		onpin={pin}
		onClose={() => (sheet = false)}
	/>
{/if}
{#if shown}
	<ProgrammeSheet
		item={shown.item}
		channel={shown.c}
		{now}
		onClose={() => (selected = null)}
		onchanged={refresh}
	/>
{/if}
{#if renaming}
	<RenameChannelDialog
		channel={renaming}
		onClose={() => (renaming = null)}
		onsaved={() => void invalidateAll()}
	/>
{/if}
{#if streams}
	<EventSheet event={streams} {now} onClose={() => (streams = null)} />
{/if}
{#if managing}<FollowsDialog onClose={() => (managing = false)} />{/if}

<style>
	.live {
		--gutter: clamp(16px, 3vw, 40px);
		--head-h: 56px;
		position: relative;
		/* The stage art sits behind the header, and must stay in front of the page's own colour. */
		isolation: isolate;
		display: flex;
		flex-direction: column;
		padding-bottom: 40px;
	}
	/* The grid is its own scroller, so the page is exactly one screen. */
	.fill {
		height: calc(100dvh - var(--topbar-h));
		padding-bottom: 0;
	}
	.body {
		padding: 0 var(--gutter);
	}
	.search {
		position: relative;
		display: flex;
		align-items: center;
		width: clamp(170px, 16vw, 280px);
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.search .input {
		width: 100%;
		min-height: 40px;
		padding-left: 36px;
		border-radius: var(--pill);
	}
	.more {
		position: relative;
	}
	.failed {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 var(--gutter) 8px;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.empty {
		padding-inline: var(--gutter);
	}
	.empty h2 {
		color: var(--text-hi);
		margin-bottom: 8px;
	}
	.empty a {
		color: var(--action);
	}
	.empty .btn {
		align-self: center;
	}
	.search-row {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 48px;
		padding: 0 8px 4px 16px;
	}
	.search-row .search {
		flex: 1;
		width: auto;
	}
	@media (max-width: 699px) {
		.live {
			padding-bottom: 16px;
		}
	}
</style>
