<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import * as api from '#lib/api/index.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, Confirm, toasts } from '@koblibs/ui';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import LeagueManage from '#lib/sports/LeagueManage.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { off, on } from '#lib/state/events.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';
	import { AUTO_WANT, seasonLabel, seasonTile, unwantMessage } from '#lib/sports/sports.js';
	import { isWanting } from '#lib/media/status.js';

	let { data } = $props();
	const l = $derived(data.league);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('seasons');
	let menuOpen = $state(false);
	let confirmDelete = $state(false);
	let tint = $state<string>();

	$effect(() => {
		void l.id;
		tab = 'seasons';
		menuOpen = confirmDelete = false;
		tint = undefined;
	});

	// Adding a league enriches it in the background; reload when that lands.
	const onUpdated = (d: { show_id?: string }) => {
		if (d?.show_id === l.id) void invalidateAll();
	};
	onMount(() => {
		on('tv_show_updated', onUpdated);
	});
	onDestroy(() => off('tv_show_updated', onUpdated));

	const wanting = $derived(
		isWanting(l.auto_want_mode)
			? AUTO_WANT.find((m) => m.value === l.auto_want_mode)?.label
			: undefined
	);
	const latest = $derived(data.seasons[0]);
	const total = $derived(l.event_count ?? 0);
	const allWatched = $derived(total > 0 && l.watched_event_count === total);
	const tabs = $derived([
		{ id: 'seasons', label: `Seasons (${data.totalSeasons})` },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function act(fn: () => Promise<unknown>, done: string | ((r: unknown) => string)) {
		menuOpen = false;
		try {
			const r = await fn();
			toasts.show(typeof done === 'string' ? done : done(r));
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		}
	}
</script>

<svelte:head><title>{l.title} · Sports · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={l.title}
		backdrop={l.backdrop_url}
		poster={l.poster_url}
		logo={l.logo_url}
		back={{ label: 'Sports', href: link('/sports') }}
		facts={joinMeta(
			l.network,
			l.status === 'ended' ? 'Ended' : l.status === 'continuing' ? 'Continuing' : null,
			total ? `${total} events` : null,
			l.in_library_event_count ? `${l.in_library_event_count} in your library` : null
		)}
		overview={l.description}
		bind:tint
	>
		{#snippet pills()}
			{#if wanting}<span class="pill">Wanting: {wanting}</span>{/if}
			{#if allWatched}<span class="pill"><Check size={13} /> Watched</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if latest}
				<a class="btn btn-primary big" href={route('/sports/seasons/[id]', { id: latest.id })}>
					{seasonLabel(latest)}
					<ChevronRight size={18} />
				</a>
			{/if}
			<div class="more">
				<button
					class="icon-btn ringed big-icon"
					aria-label="More actions"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={() => (menuOpen = !menuOpen)}
				>
					<Ellipsis size={22} />
				</button>
				<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="More actions" align="start">
					{#if total}
						<button
							role="menuitem"
							onclick={() =>
								act(
									() => api.bulkUpdateShowWatchState(l.id, !allWatched),
									(r) =>
										`Marked ${(r as { updated_count: number }).updated_count} events as ${allWatched ? 'unwatched' : 'watched'}`
								)}
						>
							{allWatched ? 'Mark all as unwatched' : 'Mark all as watched'}
						</button>
					{/if}
					{#if auth.canManage}
						<hr />
						<button
							role="menuitem"
							onclick={() =>
								act(() => api.wantAllMissingSports(l.id), 'Added every missing event to Wanted')}
						>
							Want every missing event
						</button>
						{#if (l.wanted_event_count ?? 0) > 0}
							<button
								role="menuitem"
								onclick={() =>
									act(
										() => api.unwantAllSports(l.id),
										(r) => unwantMessage(r as never, 'league')
									)}
							>
								Remove all from Wanted
							</button>
						{/if}
						<button
							role="menuitem"
							onclick={() =>
								act(() => api.refreshSportsMetadata(l.id), 'Refreshing seasons and events')}
						>
							Refresh metadata
						</button>
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								tab = 'manage';
							}}
						>
							Want, edit details and add seasons
						</button>
						{#if auth.isAdmin}
							<hr />
							<button
								role="menuitem"
								class="danger"
								onclick={() => {
									menuOpen = false;
									confirmDelete = true;
								}}
							>
								Delete league…
							</button>
						{/if}
					{/if}
				</Menu>
			</div>
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="League sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'seasons'}
			{#if data.seasons.length === 0}
				<p class="empty">
					No seasons yet.{auth.canManage
						? ' They appear once the metadata provider has been read, or add one under Manage.'
						: ''}
				</p>
			{:else}
				<div class="grid">
					{#each data.seasons as s (s.id)}
						<PosterCard tile={seasonTile(s, l, route('/sports/seasons/[id]', { id: s.id }))} />
					{/each}
				</div>
			{/if}
		{:else if tab === 'manage' && auth.canManage}
			<LeagueManage league={l} />
		{/if}
	</div>
</div>

{#if confirmDelete}
	<Confirm
		title="Delete {l.title}?"
		message="The league, its seasons and events, and their files are removed. Watch history is kept. This can't be undone."
		confirmLabel="Delete league"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteSportsLeague(l.id);
			toasts.show(`Deleted ${l.title}`);
			await goto(link('/sports'));
		}}
	/>
{/if}

<style>
	.detail {
		padding-bottom: 64px;
	}
	.big {
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
	.big-icon {
		width: 48px;
		height: 48px;
	}
	.more {
		position: relative;
	}
	.panel {
		padding: 28px var(--gutter) 0;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(128px, 11vw, 190px), 1fr));
		gap: 20px 16px;
		--card-w: 100%;
	}
</style>
