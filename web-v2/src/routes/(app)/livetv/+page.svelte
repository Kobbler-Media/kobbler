<script lang="ts">
	import { goto, invalidateAll, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import X from '@lucide/svelte/icons/x';
	import { Menu, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import { liveActions } from '#lib/livetv/actions.js';
	import AlertsDialog from '#lib/livetv/AlertsDialog.svelte';
	import ChannelList from '#lib/livetv/ChannelList.svelte';
	import ChannelMenu from '#lib/livetv/ChannelMenu.svelte';
	import FilterSheet from '#lib/livetv/FilterSheet.svelte';
	import ForYouIptv from '#lib/livetv/ForYouIptv.svelte';
	import ForYouTuner from '#lib/livetv/ForYouTuner.svelte';
	import GroupList from '#lib/livetv/GroupList.svelte';
	import GuideGrid from '#lib/livetv/GuideGrid.svelte';
	import LiveHeader from '#lib/livetv/LiveHeader.svelte';
	import ProgrammeSheet from '#lib/livetv/ProgrammeSheet.svelte';
	import RenameChannelDialog from '#lib/livetv/RenameChannelDialog.svelte';
	import SearchResults from '#lib/livetv/SearchResults.svelte';
	import { blockOf } from '#lib/livetv/guideStore.svelte.js';
	import type { ChannelGroup } from '#lib/livetv/groups.js';
	import type { GuideChannel, GuideProgramme, GuideRow } from '#lib/livetv/guide.js';
	import { loadIptvGroups } from '#lib/livetv/loadLive.js';
	import { watchChannelHref } from '#lib/livetv/links.js';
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
	const view = $derived(readView(params.get('view'), phone, focus));
	const live = $derived(data.live);
	const store = $derived(live?.store);
	const { group, q } = $derived(data.query);

	// Scrolling the grid renames the day without a navigation, so the address is written here.
	let day = $state(untrack(() => params.get('day')));
	const days = $derived(dayOptions(now));
	let grid = $state<GuideGrid>();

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
	const activeGroup = $derived(groups.find((g) => g.value === group));

	let favourites = $derived(live?.favourites ?? []);
	const favouriteIds = $derived(new Set(favourites.map((r) => r.channel.id)));
	const lead = $derived(
		group
			? []
			: [
					{ id: 'fav', label: 'Favourites', rows: favourites },
					{
						id: 'recent',
						label: 'Recently watched',
						rows: (live?.recent ?? []).filter((r) => !favouriteIds.has(r.channel.id))
					}
				]
	);

	let selected = $state<{ p: GuideProgramme; c: GuideChannel } | null>(null);
	let renaming = $state<GuideChannel | null>(null);
	let sheet = $state(false);
	let menuOpen = $state(false);
	let alerts = $state(false);
	let searching = $state(false);
	let query = $derived(q);
	let forYou = $state<ForYouIptv>();

	function go(patch: Record<string, string | undefined>, replace = false) {
		const next: Record<string, string | undefined> = {
			source: live?.source,
			view: params.get('view') ?? undefined,
			group: group || undefined,
			lang: data.query.allLanguages ? 'all' : undefined,
			q: q || undefined,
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

	function setDay(id: string) {
		sheet = false;
		grid?.jump(dayAnchor(id, now));
	}
	function showDay(id: string) {
		day = id === dayId(now) ? null : id;
		const url = new URL(page.url.href);
		if (day) url.searchParams.set('day', day);
		else url.searchParams.delete('day');
		void replaceState(url, page.state);
	}

	const refresh = () => store?.refresh();
	const opened = Date.now();
	const tick = setInterval(() => {
		now = Date.now();
		// The favourites were read with the page, so they need a new one once the hours move on.
		if (blockOf(now) !== blockOf(opened) && lead.length) void invalidateAll();
	}, 30_000);
	onMount(() => {
		onDebounced('livetv_guide_synced', refresh);
		onDebounced('livetv_recording_updated', refresh);
	});
	onDestroy(() => {
		clearInterval(tick);
		clearTimeout(typing);
		off('livetv_guide_synced', refresh);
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

	async function favourite(c: GuideChannel, programmes: GuideProgramme[]) {
		const on = favouriteIds.has(c.id);
		try {
			if (c.source === 'tuner') await api.updateLivetvChannel(c.id, { favourite: !on });
			else if (on) await api.removeIptvFavourite(c.id);
			else await api.addIptvFavourite(c.id);
			const row: GuideRow = { channel: c, programmes };
			favourites = on ? favourites.filter((r) => r.channel.id !== c.id) : [...favourites, row];
		} catch (e) {
			toasts.error(`Could not update ${c.name}`, e);
		}
	}

	async function record(p: GuideProgramme, c: GuideChannel) {
		try {
			if (c.source === 'tuner') await api.createLivetvRecording({ guide_id: p.id });
			else await api.recordFromEpg({ epg_id: p.id });
			toasts.show(`Recording ${p.title}`);
			refresh();
		} catch (e) {
			toasts.error('Could not start that recording', e);
		}
	}

	async function hide(c: GuideChannel) {
		try {
			if (c.source === 'tuner') await api.updateLivetvChannel(c.id, { enabled: false });
			else await api.updateIptvChannel(c.id, { enabled: false });
			toasts.show(`${c.name} is hidden`);
			await invalidateAll();
		} catch (e) {
			toasts.error(`Could not hide ${c.name}`, e);
		}
	}

	const actions = $derived(
		live
			? liveActions({
					source: live.source,
					canManage: auth.canManage,
					isAdmin: auth.isAdmin,
					allLanguages: data.query.allLanguages,
					onalerts: () => (alerts = true),
					onlanguages: () => go({ lang: data.query.allLanguages ? undefined : 'all' })
				})
			: []
	);
	const column = $derived(view === 'now' && width >= 1100 && groups.length > 0);
	const channelHref = (c: GuideChannel) =>
		c.source === 'iptv'
			? route('/livetv/iptv/[id]', { id: c.id })
			: watchChannelHref('tuner', c.id);

	// Keep the open sheet in step with reloaded guide data (a new recording flag, say).
	const shown = $derived(
		selected && {
			c: selected.c,
			p: store?.programmes(selected.c.id).find((p) => p.id === selected?.p.id) ?? selected.p
		}
	);
</script>

<svelte:head>
	<title>{view === 'guide' ? 'Guide' : 'On now'} · Live TV · kobbler</title>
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
			placeholder="Channel or programme"
			aria-label="Search channels and programmes"
			autofocus={phone}
			bind:value={query}
			oninput={() => search(query)}
		/>
	</form>
{/snippet}

<div class="live" class:fill={view === 'guide' && !q && !!store?.total}>
	{#if phone && (searching || q)}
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
			onsource={(source) => go({ source, group: undefined, q: undefined })}
		>
			{#snippet tools()}
				{#if live && phone}
					<button class="icon-btn" aria-label="Search" onclick={() => (searching = true)}>
						<Search size={19} />
					</button>
					<button
						class="icon-btn filter"
						class:active={!!group}
						aria-label={group ? `Filter: ${activeGroup?.label ?? group}` : 'Filter'}
						onclick={() => (sheet = true)}
					>
						<SlidersHorizontal size={19} />
					</button>
				{:else if live}
					{#if view === 'guide' && !q}
						<button class="icon-btn" aria-label="Earlier" onclick={() => grid?.page(-1)}>
							<ChevronLeft size={20} />
						</button>
						<select
							class="select"
							aria-label="Day"
							value={day ?? dayId(now)}
							onchange={(e) => setDay(e.currentTarget.value)}
						>
							{#each days as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
						</select>
						<button class="icon-btn" aria-label="Later" onclick={() => grid?.page(1)}>
							<ChevronRight size={20} />
						</button>
					{/if}
					{#if !column && view !== 'foryou' && groups.length}
						<button class="btn btn-quiet pick-group" onclick={() => (sheet = true)}>
							<SlidersHorizontal size={16} />
							<span>{activeGroup?.label ?? `All ${noun}`}</span>
						</button>
					{/if}
					{@render searchBox()}
					<div class="more">
						<button
							class="icon-btn"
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

	{#if store?.failed}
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
					<a href={route('/settings/[group]', { group: 'livetv' })}>Settings</a> and the guide fills in
					after the first sync.
				{:else}
					Ask an admin to add an IPTV provider or an antenna tuner.
				{/if}
			</p>
		</div>
	{:else if live.hits}
		<div class="body">
			{#key q}
				<SearchResults
					{q}
					{store}
					hits={live.hits}
					{now}
					menu={channelMenu}
					onselect={(p, c) => (selected = { p, c })}
				/>
			{/key}
		</div>
	{:else if view === 'foryou'}
		<div class="for-you">
			{#if live.source === 'iptv'}
				<ForYouIptv bind:this={forYou} {now} onalerts={() => (alerts = true)} />
			{:else}<ForYouTuner />{/if}
		</div>
	{:else if !store.total}
		<div class="empty">
			<h2>No channels here</h2>
			<button class="btn btn-ghost" onclick={() => go({ group: undefined })}>
				Show all channels
			</button>
		</div>
	{:else if view === 'guide'}
		{#key store}
			<GuideGrid
				bind:this={grid}
				{store}
				{now}
				start={dayAnchor(day, now)}
				{focus}
				selectedId={selected?.p.id ?? null}
				{channelHref}
				onselect={(p, c) => (selected = { p, c })}
				onday={showDay}
			/>
		{/key}
	{:else}
		<div class="body" class:column>
			{#if column}
				<aside>
					<GroupList
						{groups}
						current={group}
						{noun}
						onpick={(v) => go({ group: v || undefined })}
						onpin={pin}
					/>
				</aside>
			{/if}
			<ChannelList
				{store}
				{lead}
				label={activeGroup?.label ?? 'All channels'}
				{now}
				menu={channelMenu}
			/>
		</div>
	{/if}
</div>

{#snippet channelMenu(c: GuideChannel, close: () => void)}
	{@const programmes = store?.programmes(c.id) ?? []}
	<ChannelMenu
		channel={c}
		{programmes}
		{now}
		favourite={favouriteIds.has(c.id)}
		onClose={close}
		onfavourite={() => favourite(c, programmes)}
		onrecord={(p) => record(p, c)}
		onrename={() => (renaming = c)}
		onhide={() => hide(c)}
	/>
{/snippet}

{#if sheet}
	<FilterSheet
		days={view === 'guide' ? days : null}
		day={day ?? dayId(now)}
		{groups}
		{group}
		{noun}
		actions={phone ? actions : []}
		onday={setDay}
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
		programme={shown.p}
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
{#if alerts}
	<AlertsDialog onClose={() => (alerts = false)} onchanged={() => forYou?.reload()} />
{/if}

<style>
	.live {
		--gutter: clamp(16px, 3vw, 40px);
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
	.search {
		position: relative;
		display: flex;
		align-items: center;
		width: clamp(150px, 12vw, 280px);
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
	.select {
		width: auto;
		min-height: 40px;
		border-radius: var(--pill);
	}
	.pick-group {
		min-height: 40px;
		max-width: 220px;
		padding: 0 16px;
	}
	.pick-group span {
		overflow: hidden;
		text-overflow: ellipsis;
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
	.filter {
		position: relative;
	}
	.filter.active::after {
		content: '';
		position: absolute;
		top: 9px;
		right: 8px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--action);
	}
	@media (max-width: 699px) {
		.live {
			padding-bottom: 16px;
		}
		.fill {
			height: calc(100dvh - var(--topbar-h) - 64px - env(safe-area-inset-bottom, 0px));
			padding-bottom: 0;
		}
	}
</style>
