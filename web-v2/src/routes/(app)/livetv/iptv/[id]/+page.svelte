<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import Star from '@lucide/svelte/icons/star';
	import Play from '@lucide/svelte/icons/play';
	import Heart from '@lucide/svelte/icons/heart';
	import History from '@lucide/svelte/icons/history';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import { Menu, Tabs, toasts } from '@koblibs/ui';
	import ChannelLogo from '#lib/livetv/ChannelLogo.svelte';
	import IptvChannelManage from '#lib/livetv/IptvChannelManage.svelte';
	import ProgrammeSheet from '#lib/livetv/ProgrammeSheet.svelte';
	import SlotRecordingDialog from '#lib/livetv/SlotRecordingDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { follows } from '#lib/livetv/follows.svelte.js';
	import LiveHeader from '#lib/livetv/LiveHeader.svelte';
	import { link } from '#lib/shell/link.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { joinMeta } from '#lib/media/format.js';
	import {
		airState,
		canCatchUp,
		clock,
		minutesLabel,
		nowAndNext,
		progress,
		type GuideProgramme
	} from '#lib/livetv/guide.js';
	import { byDay } from '#lib/livetv/schedule.js';
	import { watchChannelHref } from '#lib/livetv/links.js';

	let { data } = $props();
	let now = $state(Date.now());
	const tick = setInterval(() => (now = Date.now()), 30_000);
	onDestroy(() => clearInterval(tick));
	onMount(() => void follows.load());

	$effect(() => shell.showBack({ label: 'Live TV', href: link('/livetv', { source: 'iptv' }) }));

	let tab = $state('schedule');
	let menuOpen = $state(false);
	let slot = $state(false);
	let selected = $state<GuideProgramme | null>(null);
	let showPast = $state(false);

	const ch = $derived(data.row.channel);
	const cur = $derived(nowAndNext(data.row.programmes, now));
	const show = $derived(cur.now ?? cur.next);
	const visible = $derived(
		data.row.programmes.filter((p) => showPast || airState(p, now) !== 'past')
	);
	const days = $derived(byDay(visible, (p) => p.start, now));
	const hasPast = $derived(data.row.programmes.some((p) => airState(p, now) === 'past'));

	const tabs = $derived([
		{ id: 'schedule', label: 'Schedule' },
		{ id: 'sources', label: `Sources (${data.sources.length})` },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	function noteWatch() {
		api
			.recordIptvWatch(ch.id)
			.catch((e) => toasts.error('Could not add this channel to your history', e));
	}

	async function toggleFavourite() {
		try {
			if (data.favourite) await api.removeIptvFavourite(ch.id);
			else await api.addIptvFavourite(ch.id);
			toasts.show(data.favourite ? 'Removed from favourites' : 'Added to favourites');
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update your favourites', e);
		}
	}

	async function recordNow() {
		menuOpen = false;
		if (!cur.now) return;
		try {
			await api.recordFromEpg({ epg_id: cur.now.id });
			toasts.show(`Recording ${cur.now.title}`);
		} catch (e) {
			toasts.error('Could not start that recording', e);
		}
	}

	function health(score: number) {
		return score >= 80 ? 'good' : score >= 50 ? 'fair' : 'poor';
	}
</script>

<svelte:head><title>{ch.name} · IPTV · kobbler</title></svelte:head>

<div class="bar-wide"><LiveHeader title="Live TV" current={null} source="iptv" /></div>
<div class="page">
	<header class="hero">
		{#if ch.logo}<ChannelLogo name={ch.name} logo={ch.logo} size={84} />{/if}
		<div class="info">
			<h1>{ch.name}</h1>
			<p class="muted">
				{joinMeta(
					data.channel.category,
					data.channel.language?.toUpperCase(),
					ch.catchupDays != null ? 'Catch up available' : null
				)}
			</p>
			{#if cur.now}
				<p class="now">
					<strong>{cur.now.title}</strong>
					<span class="muted">
						{clock(cur.now.start)} to {clock(cur.now.end)} · {minutesLabel(
							(cur.now.end - now) / 60_000
						)} left
					</span>
				</p>
				<div class="bar"><span style:width="{progress(cur.now, now)}%"></span></div>
			{/if}
			{#if cur.next}<p class="muted next">Next: {cur.next.title} at {clock(cur.next.start)}</p>{/if}
			<div class="actions">
				<a class="btn btn-primary big" href={watchChannelHref('iptv', ch.id)} onclick={noteWatch}>
					<Play size={18} fill="currentColor" /> Watch live
				</a>
				<button class="btn btn-ghost big" aria-pressed={data.favourite} onclick={toggleFavourite}>
					<Heart size={18} fill={data.favourite ? 'currentColor' : 'none'} />
					{data.favourite ? 'In favourites' : 'Favourite'}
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
					<Menu
						open={menuOpen}
						onClose={() => (menuOpen = false)}
						label="More actions"
						align="start"
					>
						{#if auth.canManage && cur.now}<button role="menuitem" onclick={recordNow}>
								Record what's on now
							</button>{/if}
						{#if auth.canManage}<button
								role="menuitem"
								onclick={() => {
									menuOpen = false;
									slot = true;
								}}
							>
								Record a time slot…
							</button>{/if}
						{#if show}<button role="menuitem" onclick={() => follows.toggle(show.title, 'title')}>
								{follows.has(show.title) ? 'Stop following' : 'Follow'}
								{show.title}
							</button>{/if}
						<a
							role="menuitem"
							href={link('/livetv', { source: 'iptv', view: 'guide', channel: ch.id })}
						>
							Open the guide
						</a>
					</Menu>
				</div>
			</div>
		</div>
	</header>

	<Tabs {tabs} bind:value={tab} label="Channel sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'schedule'}
			{#if hasPast}
				<button class="btn btn-quiet btn-sm toggle" onclick={() => (showPast = !showPast)}>
					{showPast ? 'Hide earlier programmes' : 'Show earlier programmes'}
				</button>
			{/if}
			{#if days.length === 0}
				<p class="empty">No guide data for this channel.</p>
			{/if}
			{#each days as d (d.label)}
				<section class="day">
					<h2>{d.label}</h2>
					<ul>
						{#each d.items as p (p.id)}
							{const st = $derived(airState(p, now))}
							<li class={{ past: st === 'past' }}>
								<button class="row" onclick={() => (selected = p)}>
									<span class="time">{clock(p.start)}</span>
									<span class="t">
										{#if follows.has(p.title)}<Star
												size={14}
												fill="currentColor"
												aria-label="Following"
											/>{/if}
										{p.title}
									</span>
									{#if st === 'live'}<span class="live">Live</span>{/if}
								</button>
								{#if auth.canManage && canCatchUp(p, ch, now)}
									<a
										class="btn btn-quiet btn-sm"
										href={watchChannelHref('iptv', ch.id, { catchup: p.id })}
									>
										<History size={16} /> Catch up
									</a>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		{:else if tab === 'manage'}
			<IptvChannelManage channel={data.channel} />
		{:else}
			{#if data.sources.length === 0}
				<p class="empty">No sources for this channel.</p>
			{:else}
				<ul class="sources">
					{#each data.sources as s (s.id)}
						<li>
							<div>
								<strong>{s.name ?? s.provider_name ?? 'Source'}</strong>
								<span class="muted">{joinMeta(s.provider_name, s.quality, s.stream_type)}</span>
							</div>
							<span
								class="health {health(s.health_score)}"
								title="Health {Math.round(s.health_score)}%"
							>
								<span class="meter"><span style:width="{s.health_score}%"></span></span>
								{Math.round(s.health_score)}%
							</span>
							<a
								class="btn btn-quiet btn-sm"
								href={watchChannelHref('iptv', ch.id, { stream: s.id })}
								onclick={noteWatch}
							>
								<Play size={16} /> Play this source
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>
</div>

{#if selected}
	<ProgrammeSheet
		item={{ start: selected.start, end: selected.end, shows: [selected] }}
		channel={ch}
		{now}
		onClose={() => (selected = null)}
		onchanged={() => void invalidateAll()}
	/>
{/if}
{#if slot}
	<SlotRecordingDialog
		channel={{ id: ch.id, name: ch.name }}
		onClose={() => (slot = false)}
		onsaved={() => void invalidateAll()}
	/>
{/if}

<style>
	.page {
		--gutter: 0px;
	}
	@media (max-width: 699px) {
		.bar-wide {
			display: none;
		}
	}
	.hero {
		display: flex;
		gap: clamp(16px, 3vw, 36px);
		align-items: flex-start;
		padding: 0 0 20px;
		flex-wrap: wrap;
	}
	.info {
		flex: 1;
		min-width: min(100%, 280px);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	h1 {
		font-size: var(--fs-3xl);
	}
	.now {
		margin-top: 10px;
	}
	.bar {
		height: 4px;
		max-width: 420px;
		border-radius: 2px;
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 16px;
	}
	.big {
		min-height: 48px;
		padding: 0 22px;
	}
	.big-icon {
		width: 48px;
		height: 48px;
	}
	.more {
		position: relative;
	}
	.panel {
		padding-top: 20px;
	}
	.toggle {
		margin-bottom: 12px;
	}
	.day {
		margin-bottom: 24px;
		max-width: 860px;
	}
	.day h2 {
		font-size: var(--fs-lg);
		margin-bottom: 8px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.day li {
		display: flex;
		align-items: center;
		gap: 8px;
		border-bottom: 1px solid var(--line-soft);
	}
	.day li.past {
		opacity: 0.65;
	}
	.row {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 52px;
		padding: 0 8px;
		text-align: left;
		border-radius: var(--r1);
		min-width: 0;
	}
	.row:hover {
		background: var(--elev1);
	}
	.time {
		width: 48px;
		flex: none;
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.t {
		flex: 1;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 600;
	}
	.t :global(svg) {
		display: inline;
		margin-right: 4px;
		vertical-align: -1px;
		color: var(--acc-home);
	}
	.live {
		padding: 2px 10px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
	.sources {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: 860px;
	}
	.sources li {
		display: flex;
		align-items: center;
		gap: 14px;
		flex-wrap: wrap;
		padding: 12px 16px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	.sources li > div {
		flex: 1;
		min-width: 180px;
		display: flex;
		flex-direction: column;
	}
	.health {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: var(--fs-sm);
		font-variant-numeric: tabular-nums;
	}
	.meter {
		width: 70px;
		height: 6px;
		border-radius: 3px;
		background: var(--elev3);
		overflow: hidden;
	}
	.meter span {
		display: block;
		height: 100%;
		background: currentColor;
	}
	.good {
		color: var(--ok);
	}
	.fair {
		color: var(--warn);
	}
	.poor {
		color: var(--err);
	}
</style>
