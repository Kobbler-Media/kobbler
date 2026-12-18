<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode } from '#lib/api/types.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import EventRow from '#lib/sports/EventRow.svelte';
	import SeasonManage from '#lib/sports/SeasonManage.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';
	import {
		anyWanted,
		byAirDate,
		eventLabel,
		nextToPlay,
		seasonLabel,
		unwantMessage
	} from '#lib/sports/sports.js';

	let { data } = $props();
	const s = $derived(data.season);
	const l = $derived(data.league);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('events');
	let menuOpen = $state(false);
	let releasesFor = $state<TvEpisode | null>(null);
	let tint = $state<string>();
	$effect(() => {
		void s.id;
		tab = 'events';
		menuOpen = false;
		releasesFor = null;
		tint = undefined;
	});

	const next = $derived(nextToPlay(s.episodes));
	const groups = $derived(byAirDate(s.episodes));
	const have = $derived(s.episodes.filter((e) => e.is_in_library).length);
	const allWatched = $derived(s.episodes.length > 0 && s.episodes.every((e) => e.watched));
	const wanted = $derived(anyWanted(s.episodes));
	const tabs = $derived([
		{ id: 'events', label: `Events (${s.episodes.length})` },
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

	const toggleWatched = (e: TvEpisode) =>
		act(
			() =>
				api.updateEpisodeWatchState(e.id, {
					watched: !e.watched,
					watched_at: e.watched ? null : new Date().toISOString()
				}),
			e.watched ? 'Marked as unwatched' : 'Marked as watched'
		);
	const setWant = (e: TvEpisode, want: boolean) =>
		act(
			() => (want ? api.wantSportsEvent(e.id) : api.unwantSportsEvent(e.id)),
			want ? 'Added to Wanted' : 'Removed from Wanted'
		);
</script>

<svelte:head><title>{seasonLabel(s)} · {l.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title="{l.title} {seasonLabel(s)}"
		backdrop={l.backdrop_url}
		poster={s.poster_url ?? l.poster_url}
		back={{ label: l.title, href: route('/sports/[id]', { id: l.id }) }}
		facts={joinMeta(
			`${s.episodes.length} events`,
			have ? `${have} in your library` : null,
			s.is_special ? 'Special' : null
		)}
		overview={s.description}
		bind:tint
	>
		{#snippet pills()}
			{#if allWatched}<span class="pill"><Check size={13} /> Watched</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if next}
				<a
					class="btn btn-primary big"
					href={route('/play/[kind]/[id]', { kind: 'episode', id: next.id })}
				>
					<Play size={18} fill="currentColor" /> Play {eventLabel(next)}
				</a>
			{/if}
			{#if s.episodes.length}
				<button
					class="btn btn-ghost big"
					onclick={() =>
						act(
							() => api.bulkUpdateSeasonWatchState(s.id, !allWatched),
							(r) =>
								`Marked ${(r as { updated_count: number }).updated_count} events as ${allWatched ? 'unwatched' : 'watched'}`
						)}
				>
					<Check size={18} />
					{allWatched ? 'Mark unwatched' : 'Mark watched'}
				</button>
			{/if}
			{#if auth.canManage}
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
					<Menu
						open={menuOpen}
						onClose={() => (menuOpen = false)}
						label="More actions"
						align="start"
					>
						<button
							role="menuitem"
							onclick={() => act(() => api.wantSportsSeason(s.id), 'Added the season to Wanted')}
						>
							Want every missing event
						</button>
						{#if wanted}
							<button
								role="menuitem"
								onclick={() =>
									act(
										() => api.unwantSportsSeason(s.id),
										(r) => unwantMessage(r as never, 'season')
									)}
							>
								Remove all from Wanted
							</button>
						{/if}
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								tab = 'manage';
							}}
						>
							Edit season and add events
						</button>
					</Menu>
				</div>
			{/if}
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="Season sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'events'}
			{#if s.episodes.length === 0}<p class="empty">No events in this season yet.</p>{/if}
			{#each groups as g (g.label)}
				<section>
					<h2>{g.label}</h2>
					<ul>
						{#each g.items as e (e.id)}
							<EventRow
								event={e}
								onwatched={toggleWatched}
								onwant={setWant}
								onreleases={(x) => (releasesFor = x)}
							/>
						{/each}
					</ul>
				</section>
			{/each}
		{:else if tab === 'manage' && auth.canManage}
			<SeasonManage season={s} />
		{/if}
	</div>
</div>

{#if releasesFor}
	{@const e = releasesFor}
	<ReleaseDialog
		entityTitle="{l.title} {eventLabel(e)}"
		scopeLabel="sport"
		searchFn={(q, scope) => api.searchSportsEventReleases(e.id, q, scope)}
		smartSearchFn={() => api.searchSportsEventReleases(e.id)}
		queueFn={async (r, source) => {
			await api.queueSportsEventRelease(e.id, source, r as unknown as Record<string, unknown>);
			await invalidateAll();
		}}
		wantFn={e.is_in_library
			? undefined
			: async () => {
					await api.wantSportsEvent(e.id);
					await invalidateAll();
				}}
		onClose={() => (releasesFor = null)}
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
		max-width: 100%;
	}
	.big-icon {
		width: 48px;
		height: 48px;
	}
	.more {
		position: relative;
	}
	.panel {
		padding: 24px var(--gutter) 0;
	}
	section {
		max-width: 980px;
		margin-bottom: 22px;
	}
	h2 {
		font-size: var(--fs-md);
		color: var(--text-md);
		margin-bottom: 4px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
</style>
