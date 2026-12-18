<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, onMount } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Search from '@lucide/svelte/icons/search';
	import GuideGrid from '#lib/livetv/GuideGrid.svelte';
	import HitList from '#lib/livetv/HitList.svelte';
	import LiveTabs from '#lib/livetv/LiveTabs.svelte';
	import ProgrammeSheet from '#lib/livetv/ProgrammeSheet.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import {
		dayLabel,
		shiftWindow,
		type GuideChannel,
		type GuideProgramme
	} from '#lib/livetv/guide.js';

	let { data } = $props();
	let now = $state(Date.now());
	let width = $state(1440);
	let selected = $state<{ p: GuideProgramme; c: GuideChannel } | null>(null);
	let query = $derived(data.q);

	const tick = setInterval(() => (now = Date.now()), 30_000);
	const refresh = () => void invalidateAll();
	onMount(() => {
		onDebounced('livetv_guide_synced', refresh);
		onDebounced('livetv_recording_updated', refresh);
	});
	onDestroy(() => {
		clearInterval(tick);
		off('livetv_guide_synced', refresh);
		off('livetv_recording_updated', refresh);
	});

	function go(patch: Record<string, string | number | undefined>) {
		const q: Record<string, string | number | undefined> = {
			source: data.source ?? undefined,
			at: page.url.searchParams.get('at') ?? undefined,
			q: data.q || undefined,
			filter: data.filter || undefined,
			n: page.url.searchParams.get('n') ?? undefined,
			...patch
		};
		void goto(link('/livetv', q), { reset: false });
	}

	const days = $derived(
		Array.from({ length: 8 }, (_, i) => {
			const d = new Date();
			d.setDate(d.getDate() + i);
			if (i) d.setHours(18, 0, 0, 0);
			return { at: i ? d.getTime() : undefined, label: i ? dayLabel(d.getTime()) : 'Today' };
		})
	);
	const dayValue = $derived(dayLabel(data.win.from + 30 * 60_000));

	function channelHref(c: GuideChannel) {
		return c.source === 'iptv' ? route('/livetv/iptv/[id]', { id: c.id }) : undefined;
	}

	// Keep the open sheet in step with reloaded guide data (a new recording flag, say).
	$effect(() => {
		const cur = selected;
		if (!cur) return;
		const fresh = data.rows
			.find((r) => r.channel.id === cur.c.id)
			?.programmes.find((p) => p.id === cur.p.id);
		if (fresh && fresh !== cur.p) selected = { p: fresh, c: cur.c };
	});
</script>

<svelte:head><title>Guide · Live TV · kobbler</title></svelte:head>
<svelte:window bind:innerWidth={width} />

<div class="page">
	<div class="page-head">
		<h1>Live TV</h1>
		{#if data.hasTuner && data.hasIptv}
			<div class="seg-bar" role="group" aria-label="Guide source">
				<button
					aria-pressed={data.source === 'tuner'}
					onclick={() => go({ source: 'tuner', filter: undefined, q: undefined, n: undefined })}
				>
					Antenna
				</button>
				<button
					aria-pressed={data.source === 'iptv'}
					onclick={() => go({ source: 'iptv', filter: undefined, q: undefined, n: undefined })}
				>
					IPTV
				</button>
			</div>
		{/if}
	</div>

	<LiveTabs current="guide" tuner={data.hasTuner && auth.canManage} />

	{#if !data.source}
		<div class="empty">
			<h2>No channels yet</h2>
			<p>
				{#if auth.isAdmin}
					Add an IPTV provider or an HDHomeRun tuner in <a href={link('/settings/livetv')}>
						Settings
					</a> and the guide fills in after the first sync.
				{:else}
					Ask an admin to add an IPTV provider or an antenna tuner.
				{/if}
			</p>
		</div>
	{:else}
		<div class="bar">
			<form
				class="search"
				role="search"
				onsubmit={(e) => {
					e.preventDefault();
					go({ q: query.trim() || undefined });
				}}
			>
				<Search size={18} aria-hidden="true" />
				<input
					class="input"
					type="search"
					placeholder="Search the guide"
					aria-label="Search the guide"
					bind:value={query}
				/>
			</form>
			{#if data.filters.length}
				<select
					class="select"
					aria-label={data.source === 'tuner' ? 'Network' : 'Group'}
					value={data.filter}
					onchange={(e) => go({ filter: e.currentTarget.value || undefined, n: undefined })}
				>
					<option value="">{data.source === 'tuner' ? 'All networks' : 'All groups'}</option>
					{#each data.filters as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
				</select>
			{/if}
			{#if !data.q}
				<div class="when">
					<button
						class="icon-btn ringed"
						aria-label="Earlier"
						onclick={() => go({ at: shiftWindow(data.win, -3).from + 30 * 60_000 })}
					>
						<ChevronLeft size={20} />
					</button>
					<button class="btn btn-quiet btn-sm" onclick={() => go({ at: undefined })}>Now</button>
					<button
						class="icon-btn ringed"
						aria-label="Later"
						onclick={() => go({ at: shiftWindow(data.win, 3).from + 30 * 60_000 })}
					>
						<ChevronRight size={20} />
					</button>
					<select
						class="select day"
						aria-label="Day"
						value={dayValue}
						onchange={(e) => go({ at: days.find((d) => d.label === e.currentTarget.value)?.at })}
					>
						{#if !days.some((d) => d.label === dayValue)}<option>{dayValue}</option>{/if}
						{#each days as d (d.label)}<option>{d.label}</option>{/each}
					</select>
				</div>
			{/if}
		</div>

		{#if data.q}
			<div class="results-head">
				<h2>
					{data.hits.length
						? `Results for "${data.q}"`
						: `Nothing in the guide matches "${data.q}"`}
				</h2>
				<button class="btn btn-quiet btn-sm" onclick={() => go({ q: undefined })}>
					Back to the guide
				</button>
			</div>
			<HitList hits={data.hits} {now} onselect={(p, c) => (selected = { p, c })} />
		{:else if data.rows.length === 0}
			<div class="empty">
				<h2>Nothing in the guide</h2>
				<p>No channels have guide data for this time{data.filter ? ' in this group' : ''}.</p>
			</div>
		{:else}
			<GuideGrid
				rows={data.rows}
				window={data.win}
				{now}
				pxPerMin={width < 700 ? 3.6 : 5}
				selectedId={selected?.p.id ?? null}
				{channelHref}
				onselect={(p, c) => (selected = { p, c })}
			/>
			{#if data.more}
				<div class="more">
					<button class="btn btn-quiet" onclick={() => go({ n: data.limit + 50 })}>
						Show more channels
					</button>
				</div>
			{/if}
		{/if}
	{/if}
</div>

{#if selected}
	<ProgrammeSheet
		programme={selected.p}
		channel={selected.c}
		{now}
		onClose={() => (selected = null)}
		onchanged={refresh}
	/>
{/if}

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
		margin-bottom: 16px;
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
	.bar > .select {
		width: auto;
		max-width: 220px;
	}
	.when {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}
	.day {
		width: auto;
	}
	.results-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	.results-head h2 {
		font-size: var(--fs-lg);
	}
	.empty h2 {
		color: var(--text-hi);
		margin-bottom: 8px;
	}
	.empty a {
		color: var(--action);
	}
	.more {
		display: flex;
		justify-content: center;
		margin-top: 16px;
	}
	@media (max-width: 700px) {
		.when {
			margin-left: 0;
			width: 100%;
		}
		.day {
			flex: 1;
		}
	}
</style>
