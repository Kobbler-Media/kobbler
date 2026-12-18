<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, Confirm, StatusPill, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import EventManage from '#lib/sports/EventManage.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatBytes, formatLeft, formatRuntime, joinMeta } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import { eventLabel, seasonLabel } from '#lib/sports/sports.js';

	let { data } = $props();
	const e = $derived(data.event);
	const l = $derived(data.league);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('overview');
	let menuOpen = $state(false);
	let releases = $state(false);
	let confirmDelete = $state(false);
	let tint = $state<string>();
	$effect(() => {
		void e.id;
		tab = 'overview';
		menuOpen = releases = confirmDelete = false;
		tint = undefined;
	});

	const playable = $derived(data.files.some((f) => f.available));
	const watched = $derived(data.watch?.watched ?? e.watched ?? false);
	const position = $derived(data.watch?.position_seconds ?? 0);
	const runtimeS = $derived((e.runtime ?? 0) * 60);
	const resumeLeft = $derived(
		position > 60 && runtimeS > position ? formatLeft(runtimeS - position) : null
	);
	const progress = $derived(resumeLeft && runtimeS ? (position / runtimeS) * 100 : null);
	const pill = $derived(e.is_in_library ? null : statusPill(false, e.want_status));
	const wanted = $derived(isActivelyWanted(e.want_status));
	const playHref = $derived(route('/play/[kind]/[id]', { kind: 'episode', id: e.id }));
	const date = $derived(
		e.air_date
			? new Date(`${e.air_date.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', {
					day: 'numeric',
					month: 'long',
					year: 'numeric'
				})
			: null
	);
	const tabs = $derived([
		{ id: 'overview', label: 'Overview' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function act(fn: () => Promise<unknown>, done: string) {
		menuOpen = false;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (err) {
			toasts.error('That did not work', err);
		}
	}
	const setWatched = (v: boolean) =>
		act(
			() =>
				api.updateEpisodeWatchState(e.id, {
					watched: v,
					watched_at: v ? new Date().toISOString() : null
				}),
			v ? 'Marked as watched' : 'Marked as unwatched'
		);
</script>

<svelte:head><title>{eventLabel(e)} · {l.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={eventLabel(e)}
		backdrop={e.still_url ?? l.backdrop_url}
		poster={l.poster_url}
		back={{
			label: `${l.title} ${seasonLabel(data.season)}`,
			href: route('/sports/seasons/[id]', { id: data.season.id })
		}}
		facts={joinMeta(l.title, date, formatRuntime(e.runtime))}
		overview={e.description}
		{progress}
		bind:tint
	>
		{#snippet pills()}
			{#if pill}<StatusPill {...pill} />{/if}
			{#if watched}<span class="pill"><Check size={13} /> Watched</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if playable}
				<a class="btn btn-primary big" href={playHref + (resumeLeft ? '' : '?from=0')}>
					<Play size={18} fill="currentColor" />
					{resumeLeft ? `Resume · ${resumeLeft}` : 'Play'}
				</a>
			{:else if auth.canManage}
				<button class="btn btn-primary big" onclick={() => (releases = true)}>Find a copy</button>
			{/if}
			<button class="btn btn-ghost big" aria-pressed={watched} onclick={() => setWatched(!watched)}>
				<Check size={18} />
				{watched ? 'Watched' : 'Mark watched'}
			</button>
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
					{#if playable && resumeLeft}<a role="menuitem" href={playHref + '?from=0'}>
							Play from the beginning
						</a>{/if}
					<a role="menuitem" href={route('/sports/seasons/[id]', { id: data.season.id })}>
						All events in {seasonLabel(data.season)}
					</a>
					{#if auth.canManage}
						<hr />
						{#if !e.is_in_library}
							<button
								role="menuitem"
								onclick={() =>
									act(
										() => (wanted ? api.unwantSportsEvent(e.id) : api.wantSportsEvent(e.id)),
										wanted ? 'Removed from Wanted' : 'Added to Wanted'
									)}
							>
								{wanted ? 'Remove from Wanted' : 'Add to Wanted'}
							</button>
						{/if}
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								releases = true;
							}}
						>
							Search releases…
						</button>
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								tab = 'manage';
							}}
						>
							Edit and manage files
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
								Delete event…
							</button>
						{/if}
					{/if}
				</Menu>
			</div>
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="Event sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'overview'}
			<dl>
				<dt>League</dt>
				<dd><a href={route('/sports/[id]', { id: l.id })}>{l.title}</a></dd>
				<dt>Season</dt>
				<dd>
					<a href={route('/sports/seasons/[id]', { id: data.season.id })}>
						{seasonLabel(data.season)}
					</a>
				</dd>
				{#if date}<dt>Date</dt>
					<dd>{date}</dd>{/if}
				{#if data.files.length}<dt>In your library</dt>
					<dd>
						{joinMeta(
							data.files[0].quality,
							data.files[0].format?.toUpperCase(),
							formatBytes(data.files[0].file_size)
						)}{data.files.length > 1 ? ` and ${data.files.length - 1} more` : ''}
					</dd>{/if}
			</dl>
		{:else if tab === 'manage' && auth.canManage}
			<EventManage
				event={e}
				files={data.files}
				season={data.season}
				onreleases={() => (releases = true)}
			/>
		{/if}
	</div>
</div>

{#if releases}
	<ReleaseDialog
		entityTitle="{l.title} {eventLabel(e)}"
		scopeLabel="sport"
		searchFn={(q, scope) => api.searchSportsEventReleases(e.id, q, scope)}
		smartSearchFn={() => api.searchSportsEventReleases(e.id)}
		queueFn={async (r, source) => {
			await api.queueSportsEventRelease(e.id, source, r as unknown as Record<string, unknown>);
			await invalidateAll();
		}}
		wantFn={e.is_in_library || wanted
			? undefined
			: async () => {
					await api.wantSportsEvent(e.id);
					await invalidateAll();
				}}
		onClose={() => (releases = false)}
	/>
{/if}

{#if confirmDelete}
	<Confirm
		title="Delete {eventLabel(e)}?"
		message="The event and its files are removed from your library. This can't be undone."
		confirmLabel="Delete event"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteSportsEvent(e.id);
			toasts.show(`Deleted ${eventLabel(e)}`);
			await goto(route('/sports/seasons/[id]', { id: data.season.id }));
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
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 24px;
		margin: 0;
		max-width: 720px;
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
	}
	dd a:hover {
		color: var(--action);
	}
</style>
