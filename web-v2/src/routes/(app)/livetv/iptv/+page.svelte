<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import Star from '@lucide/svelte/icons/star';
	import * as api from '#lib/api/index.js';
	import Rail from '#lib/ui/Rail.svelte';
	import { Menu, toasts } from '@koblibs/ui';
	import ChannelCard from '#lib/livetv/ChannelCard.svelte';
	import AlertsDialog from '#lib/livetv/AlertsDialog.svelte';
	import { link, route } from '#lib/shell/link.js';
	import {
		clock,
		minutesLabel,
		nowAndNext,
		progress,
		dayLabel,
		type GuideRow
	} from '#lib/livetv/guide.js';
	import { catchUpItems } from '#lib/livetv/schedule.js';
	import { watchChannelHref } from '#lib/livetv/links.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
	let now = $state(Date.now());
	let query = $derived(data.q);
	let menuOpen = $state(false);
	let alerts = $state(false);
	const tick = setInterval(() => (now = Date.now()), 30_000);
	onDestroy(() => clearInterval(tick));

	const live = $derived(data.matches.filter((m) => m.is_live));
	const upcoming = $derived(data.matches.filter((m) => !m.is_live));
	const catchup = $derived(catchUpItems(data.favourites, now));

	function go(patch: Record<string, string | number | undefined>) {
		const q: Record<string, string | number | undefined> = {
			group: data.group || undefined,
			q: data.q || undefined,
			lang: data.allLanguages ? 'all' : undefined,
			n: page.url.searchParams.get('n') ?? undefined,
			...patch
		};
		void goto(link('/livetv/iptv', q), { reset: false });
	}

	function nowMeta(row: GuideRow) {
		const { now: cur } = nowAndNext(row.programmes, now);
		return cur
			? {
					title: cur.title,
					meta: `${row.channel.name} · ${minutesLabel((cur.end - now) / 60_000)} left`,
					progress: progress(cur, now)
				}
			: { title: null, meta: null, progress: null };
	}

	async function toggleGroup(id: string) {
		const on = data.favGroups.includes(id);
		try {
			if (on) await api.removeIptvFavouriteGroup(id);
			else await api.addIptvFavouriteGroup(id);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update that group', e);
		}
	}

	const channelHref = (id: string) => route('/livetv/iptv/[id]', { id });
	const activeGroup = $derived(data.groups.find((g) => g.slug === data.group));
</script>

<svelte:head><title>IPTV channels · kobbler</title></svelte:head>

<div class="page">
	<div class="page-head">
		<h1>IPTV channels</h1>
		<div class="head-actions">
			<a class="btn btn-quiet btn-sm" href={link('/livetv', { source: 'iptv' })}>Guide</a>
			<div class="more">
				<button
					class="icon-btn ringed"
					aria-label="More actions"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={() => (menuOpen = !menuOpen)}
				>
					<Ellipsis size={22} />
				</button>
				<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="More actions">
					<button
						role="menuitem"
						onclick={() => {
							menuOpen = false;
							alerts = true;
						}}
					>
						Programme alerts…
					</button>
					<button
						role="menuitem"
						onclick={() => {
							menuOpen = false;
							go({ lang: data.allLanguages ? undefined : 'all' });
						}}
					>
						{data.allLanguages ? 'Only my languages' : 'Show every language'}
					</button>
					<a role="menuitem" href={link('/livetv/recordings')}>Recordings</a>
					{#if auth.canManage}<a role="menuitem" href={link('/livetv/iptv/review')}>
							Review streams
						</a>{/if}
				</Menu>
			</div>
		</div>
	</div>
</div>

<div class="rails">
	{#if live.length}
		<Rail title="On now for you">
			{#each live as m (m.watch_id + m.channel_id + m.start_time)}
				<ChannelCard
					href={watchChannelHref('iptv', m.channel_id)}
					name={m.channel_name}
					logo={m.channel_icon_url}
					title={m.epg_title}
					meta="{m.channel_name} · {minutesLabel((Date.parse(m.stop_time) - now) / 60_000)} left"
					progress={progress(
						{ start: Date.parse(m.start_time), end: Date.parse(m.stop_time) },
						now
					)}
					tag="Live"
				/>
			{/each}
		</Rail>
	{/if}
	{#if upcoming.length}
		<Rail title="Coming up">
			{#each upcoming as m (m.watch_id + m.channel_id + m.start_time)}
				<ChannelCard
					href={channelHref(m.channel_id)}
					name={m.channel_name}
					logo={m.channel_icon_url}
					title={m.epg_title}
					meta="{dayLabel(m.start_time, now)} {clock(m.start_time)} · {m.channel_name}"
				/>
			{/each}
		</Rail>
	{/if}
	{#if data.favourites.length}
		<Rail title="Your channels">
			{#each data.favourites as row (row.channel.id)}
				{@const n = nowMeta(row)}
				<ChannelCard
					href={channelHref(row.channel.id)}
					name={row.channel.name}
					logo={row.channel.logo}
					title={n.title}
					meta={n.meta}
					progress={n.progress}
				/>
			{/each}
		</Rail>
	{/if}
	{#if data.recent.length}
		<Rail title="Recently watched">
			{#each data.recent as row (row.channel.id)}
				{@const n = nowMeta(row)}
				<ChannelCard
					href={channelHref(row.channel.id)}
					name={row.channel.name}
					logo={row.channel.logo}
					title={n.title}
					meta={n.meta}
					progress={n.progress}
				/>
			{/each}
		</Rail>
	{/if}
	{#if catchup.length}
		<Rail title="Catch up">
			{#each catchup as c (c.channel.id + c.programme.id)}
				<ChannelCard
					href={watchChannelHref('iptv', c.channel.id, { catchup: c.programme.id })}
					name={c.channel.name}
					logo={c.channel.logo}
					title={c.programme.title}
					meta="{dayLabel(c.programme.start, now)} {clock(c.programme.start)} · {c.channel.name}"
				/>
			{/each}
		</Rail>
	{/if}
</div>

<div class="page browse">
	<div class="tools">
		<form
			class="search"
			role="search"
			onsubmit={(e) => {
				e.preventDefault();
				go({ q: query.trim() || undefined, n: undefined });
			}}
		>
			<Search size={18} aria-hidden="true" />
			<input
				class="input"
				type="search"
				placeholder="Search channels"
				aria-label="Search channels"
				bind:value={query}
			/>
		</form>
	</div>
	<div class="groups" role="group" aria-label="Channel groups">
		<button
			class="chip"
			aria-pressed={!data.group}
			onclick={() => go({ group: undefined, n: undefined })}
		>
			All
		</button>
		{#each data.groups as g (g.id)}
			<button
				class="chip"
				aria-pressed={data.group === g.slug}
				onclick={() => go({ group: g.slug, n: undefined })}
			>
				{#if data.favGroups.includes(g.id)}<Star
						size={14}
						fill="currentColor"
						aria-label="Favourite group"
					/>{/if}
				{g.name} <span class="count">{g.channel_count}</span>
			</button>
		{/each}
	</div>
	<div class="list-head">
		<h2>{activeGroup?.name ?? (data.q ? `Channels matching "${data.q}"` : 'All channels')}</h2>
		<span class="muted">{data.total} channel{data.total === 1 ? '' : 's'}</span>
		{#if activeGroup}
			<button class="btn btn-quiet btn-sm" onclick={() => toggleGroup(activeGroup.id)}>
				<Star size={16} fill={data.favGroups.includes(activeGroup.id) ? 'currentColor' : 'none'} />
				{data.favGroups.includes(activeGroup.id) ? 'Favourite group' : 'Favourite this group'}
			</button>
		{/if}
	</div>
	{#if data.channels.length === 0}
		<div class="empty">
			<h2>{data.q ? 'No channels match' : 'No channels here'}</h2>
			<p>
				{data.q
					? 'Try another name, or search every language from the ⋯ menu.'
					: 'Channels appear here after the IPTV provider syncs.'}
			</p>
		</div>
	{:else}
		<div class="grid">
			{#each data.channels as row (row.channel.id)}
				{@const n = nowMeta(row)}
				<ChannelCard
					href={channelHref(row.channel.id)}
					name={row.channel.name}
					logo={row.channel.logo}
					title={n.title}
					meta={n.meta ?? row.channel.name}
					progress={n.progress}
				/>
			{/each}
		</div>
		{#if data.total > data.channels.length}
			<div class="more-row">
				<button class="btn btn-quiet" onclick={() => go({ n: data.limit + 60 })}>
					Show more channels
				</button>
			</div>
		{/if}
	{/if}
</div>

{#if alerts}
	<AlertsDialog onClose={() => (alerts = false)} onchanged={() => void invalidateAll()} />
{/if}

<style>
	.page {
		padding-bottom: 0;
	}
	.page-head {
		margin-bottom: 8px;
	}
	.head-actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.more {
		position: relative;
	}
	.rails {
		--gutter: clamp(16px, 3vw, 40px);
		display: flex;
		flex-direction: column;
	}
	.browse {
		padding-bottom: 64px;
	}
	.tools {
		display: flex;
		gap: 10px;
		margin: 16px 0 12px;
	}
	.search {
		position: relative;
		flex: 1 1 240px;
		max-width: 380px;
		display: flex;
		align-items: center;
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.search .input {
		padding-left: 38px;
	}
	.groups {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding-bottom: 6px;
		scrollbar-width: none;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		white-space: nowrap;
		font-weight: 600;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.chip[aria-pressed='true'] {
		background: var(--text-hi);
		color: var(--bg);
		border-color: var(--text-hi);
	}
	.count {
		opacity: 0.7;
		font-weight: 500;
	}
	.list-head {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		margin: 18px 0 14px;
	}
	.list-head h2 {
		font-size: var(--fs-xl);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(150px, 20vw, 220px), 1fr));
		gap: 16px;
		--wide-w: 100%;
	}
	.more-row {
		display: flex;
		justify-content: center;
		margin-top: 20px;
	}
	.empty h2 {
		color: var(--text-hi);
		margin-bottom: 8px;
	}
</style>
