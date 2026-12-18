<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import Play from '@lucide/svelte/icons/play';
	import Star from '@lucide/svelte/icons/star';
	import Search from '@lucide/svelte/icons/search';
	import * as api from '#lib/api/index.js';
	import type { LivetvBulkAction, LivetvChannel } from '#lib/api/types.js';
	import LiveTabs from '#lib/livetv/LiveTabs.svelte';
	import TunersCard from '#lib/livetv/TunersCard.svelte';
	import ChannelLogo from '#lib/livetv/ChannelLogo.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { toasts } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';
	import { watchChannelHref } from '#lib/livetv/links.js';
	import type { LineupFilters } from '#lib/livetv/lineup.js';

	let { data } = $props();
	const selected = new SvelteSet<string>();
	let busy = $state(false);
	let query = $derived(data.filters.q);

	const refresh = () => void invalidateAll();
	onMount(() => {
		onDebounced('livetv_scan_progress', refresh);
		onDebounced('livetv_guide_synced', refresh);
	});
	onDestroy(() => {
		off('livetv_scan_progress', refresh);
		off('livetv_guide_synced', refresh);
	});

	function go(patch: Partial<LineupFilters>) {
		const f = { ...data.filters, ...patch };
		selected.clear();
		void goto(
			link('/livetv/channels', {
				q: f.q || undefined,
				network: f.network || undefined,
				kind: f.kind || undefined,
				status: f.status || undefined,
				guide: f.guide || undefined
			}),
			{ reset: false }
		);
	}

	async function toggle(c: LivetvChannel, patch: { enabled?: boolean; favourite?: boolean }) {
		try {
			await api.updateLivetvChannel(c.id, patch);
			refresh();
		} catch (e) {
			toasts.error(`Could not update ${c.name}`, e);
		}
	}

	async function bulk(action: LivetvBulkAction) {
		busy = true;
		try {
			const r = await api.bulkUpdateLivetvChannels([...selected], action);
			toasts.show(`${r.updated} channel${r.updated === 1 ? '' : 's'} updated`);
			selected.clear();
			refresh();
		} catch (e) {
			toasts.error('Could not update those channels', e);
		} finally {
			busy = false;
		}
	}

	const enabledCount = $derived(data.facets?.status?.find((f) => f.value === 'enabled')?.count);
	const admin = $derived(auth.isAdmin);
</script>

<svelte:head><title>Channels · Live TV · kobbler</title></svelte:head>

<div class="page">
	<div class="page-head">
		<h1>Live TV</h1>
		<p class="muted">
			{joinMeta(
				`${data.everything} services found`,
				enabledCount != null ? `${enabledCount} on` : null,
				`${data.leases.in_use} of ${data.leases.total} tuners in use`
			)}
		</p>
	</div>
	<LiveTabs current="channels" tuner />

	{#if admin}<TunersCard tuners={data.tuners} inUse={data.leases.in_use} />{/if}

	<div class="tools">
		<form
			class="search"
			role="search"
			onsubmit={(e) => {
				e.preventDefault();
				go({ q: query.trim() });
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
		{#if data.facets?.network?.length}
			<select
				class="select"
				aria-label="Network"
				value={data.filters.network}
				onchange={(e) => go({ network: e.currentTarget.value })}
			>
				<option value="">All networks</option>
				{#each data.facets.network as f (f.value)}<option value={f.value}>
						{f.label} ({f.count})
					</option>{/each}
			</select>
		{/if}
		{#if data.facets?.type?.length}
			<select
				class="select"
				aria-label="Type"
				value={data.filters.kind}
				onchange={(e) => go({ kind: e.currentTarget.value })}
			>
				<option value="">All types</option>
				{#each data.facets.type as f (f.value)}<option value={f.value}>
						{f.label} ({f.count})
					</option>{/each}
			</select>
		{/if}
		<select
			class="select"
			aria-label="Status"
			value={data.filters.status}
			onchange={(e) => go({ status: e.currentTarget.value as LineupFilters['status'] })}
		>
			<option value="">On and hidden</option>
			<option value="enabled">On</option>
			<option value="hidden">Hidden</option>
			<option value="favourite">Favourites</option>
		</select>
		<select
			class="select"
			aria-label="Guide data"
			value={data.filters.guide}
			onchange={(e) => go({ guide: e.currentTarget.value as LineupFilters['guide'] })}
		>
			<option value="">Any guide data</option>
			<option value="yes">Has guide data</option>
			<option value="no">No guide data</option>
		</select>
	</div>

	{#if admin && data.channels.length}
		<div class="bulk">
			<span class="muted">{data.total} shown · {selected.size} selected</span>
			<button
				class="btn btn-quiet btn-sm"
				onclick={() => data.channels.forEach((c) => selected.add(c.id))}
			>
				Select all
			</button>
			{#if selected.size}
				<button class="btn btn-quiet btn-sm" onclick={() => selected.clear()}>Clear</button>
				<span class="sep"></span>
				<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => bulk('enable')}>
					Turn on
				</button>
				<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => bulk('hide')}>
					Hide
				</button>
				<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => bulk('favourite')}>
					Favourite
				</button>
				<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => bulk('unfavourite')}>
					Unfavourite
				</button>
			{/if}
		</div>
	{/if}

	{#if data.channels.length === 0}
		<div class="empty">
			<h2>{data.everything ? 'No channels match' : 'Nothing scanned yet'}</h2>
			<p>
				{data.everything
					? 'Clear a filter or change the search.'
					: 'Add a tuner above and run a channel scan.'}
			</p>
		</div>
	{:else}
		<ul class="lineup">
			{#each data.channels as c (c.id)}
				<li class:off={!c.enabled}>
					{#if admin}
						<label class="check-hit">
							<input
								type="checkbox"
								aria-label="Select {c.name}"
								checked={selected.has(c.id)}
								onchange={() => (selected.has(c.id) ? selected.delete(c.id) : selected.add(c.id))}
							/>
						</label>
					{/if}
					<ChannelLogo name={c.name} logo={c.logo_url} size={34} />
					<div class="name">
						<strong>
							{c.lcn != null ? `${c.lcn} ` : ''}{c.name}{#if c.favourite}<Star
									size={14}
									fill="currentColor"
									aria-label="Favourite"
								/>{/if}
						</strong>
						<span class="muted">
							{joinMeta(
								c.network,
								c.type_label,
								c.region,
								c.mux_label,
								c.signal_quality != null ? `signal ${c.signal_quality}%` : null,
								c.has_guide ? null : 'no guide data',
								c.enabled ? null : 'hidden'
							)}
						</span>
					</div>
					<div class="acts">
						{#if admin}
							<button
								class="btn btn-quiet btn-sm"
								onclick={() => toggle(c, { favourite: !c.favourite })}
								aria-pressed={c.favourite}
							>
								{c.favourite ? 'Unfavourite' : 'Favourite'}
							</button>
							<button
								class="btn btn-quiet btn-sm"
								onclick={() => toggle(c, { enabled: !c.enabled })}
							>
								{c.enabled ? 'Hide' : 'Turn on'}
							</button>
						{/if}
						{#if c.enabled}<a class="btn btn-quiet btn-sm" href={watchChannelHref('tuner', c.id)}>
								<Play size={16} fill="currentColor" /> Watch
							</a>{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.page-head p {
		width: 100%;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 14px;
	}
	.tools .select {
		width: auto;
	}
	.search {
		position: relative;
		flex: 1 1 220px;
		max-width: 340px;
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
	.bulk {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-bottom: 10px;
	}
	.sep {
		width: 1px;
		height: 24px;
		background: var(--line);
	}
	.lineup {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.lineup li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px;
		border-radius: var(--r2);
		background: var(--elev1);
		flex-wrap: wrap;
	}
	.lineup li.off {
		opacity: 0.6;
	}
	.name {
		flex: 1;
		min-width: 180px;
		display: flex;
		flex-direction: column;
	}
	.name strong {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.name .muted {
		font-size: var(--fs-sm);
	}
	.acts {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.empty h2 {
		color: var(--text-hi);
	}
</style>
