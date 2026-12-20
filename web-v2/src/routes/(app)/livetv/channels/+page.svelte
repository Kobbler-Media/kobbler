<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import Antenna from '@lucide/svelte/icons/antenna';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { BulkBar, Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { LivetvBulkAction, LivetvChannel } from '#lib/api/types.js';
	import LineupFilterSelects from '#lib/livetv/LineupFilters.svelte';
	import LineupRow from '#lib/livetv/LineupRow.svelte';
	import LiveHeader from '#lib/livetv/LiveHeader.svelte';
	import TunersCard from '#lib/livetv/TunersCard.svelte';
	import type { LineupFilters } from '#lib/livetv/lineup.js';
	import { toggleSelection } from '#lib/library/selection.js';
	import { joinMeta } from '#lib/media/format.js';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';

	let { data } = $props();
	let selected = $state.raw<ReadonlySet<string>>(new Set());
	let anchor: string | null = null;
	let busy = $state(false);
	let sheet = $state<'filters' | 'tuners' | null>(null);
	let query = $derived(data.filters.q);

	const admin = $derived(auth.isAdmin);
	const enabledCount = $derived(data.facets?.status?.find((f) => f.value === 'enabled')?.count);
	const filtered = $derived(
		!!(data.filters.network || data.filters.kind || data.filters.status || data.filters.guide)
	);

	const refresh = () => void invalidateAll();
	onMount(() => {
		onDebounced('livetv_scan_progress', refresh);
		onDebounced('livetv_guide_synced', refresh);
	});
	onDestroy(() => {
		clearTimeout(typing);
		off('livetv_scan_progress', refresh);
		off('livetv_guide_synced', refresh);
	});

	function clear() {
		selected = new Set();
		anchor = null;
	}

	function go(patch: Partial<LineupFilters>, replace = false) {
		const f = { ...data.filters, ...patch };
		clear();
		void goto(
			link('/livetv/channels', {
				q: f.q || undefined,
				network: f.network || undefined,
				kind: f.kind || undefined,
				status: f.status || undefined,
				guide: f.guide || undefined
			}),
			{ reset: false, replace }
		);
	}

	let typing: ReturnType<typeof setTimeout> | undefined;
	function search(wait = 250) {
		clearTimeout(typing);
		typing = setTimeout(() => {
			if (query.trim() !== data.filters.q) go({ q: query.trim() }, !!data.filters.q);
		}, wait);
	}

	function select(id: string, shift: boolean) {
		selected = toggleSelection(
			selected,
			data.channels.map((c) => c.id),
			id,
			anchor,
			shift
		);
		anchor = id;
	}

	async function patch(c: LivetvChannel, change: { enabled?: boolean; favourite?: boolean }) {
		try {
			await api.updateLivetvChannel(c.id, change);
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
			clear();
			refresh();
		} catch (e) {
			toasts.error('Could not update those channels', e);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Antenna channels · Live TV · kobbler</title></svelte:head>

<LiveHeader title="Antenna channels" current={null} source="tuner">
	{#snippet section()}
		<p>
			<strong class="wide">Antenna channels</strong>
			{joinMeta(
				enabledCount != null ? `${enabledCount} of ${data.everything} on` : null,
				`${data.leases.in_use} of ${data.leases.total} tuners busy`
			)}
		</p>
	{/snippet}
	{#snippet tools()}
		{#if admin}
			<button class="icon-btn" aria-label="Tuners" onclick={() => (sheet = 'tuners')}>
				<Antenna size={19} />
			</button>
		{/if}
		<button
			class="icon-btn narrow"
			class:active={filtered}
			aria-label="Filter"
			onclick={() => (sheet = 'filters')}
		>
			<SlidersHorizontal size={19} />
		</button>
	{/snippet}
</LiveHeader>

<div class="page body">
	<div class="tools">
		<form
			class="search"
			role="search"
			onsubmit={(e) => {
				e.preventDefault();
				search(0);
			}}
		>
			<Search size={17} aria-hidden="true" />
			<input
				class="input"
				type="search"
				placeholder="Search channels"
				aria-label="Search channels"
				bind:value={query}
				oninput={() => search()}
			/>
		</form>
		<div class="wide">
			<LineupFilterSelects filters={data.filters} facets={data.facets} onchange={go} />
		</div>
	</div>

	{#if admin && !data.tuners.length}
		<TunersCard tuners={data.tuners} inUse={data.leases.in_use} />
	{/if}

	{#if data.channels.length === 0}
		<div class="empty">
			<h2>{data.everything ? 'No channels match' : 'Nothing scanned yet'}</h2>
			<p>
				{data.everything
					? 'Clear a filter or change the search.'
					: 'Add a tuner and run a channel scan.'}
			</p>
		</div>
	{:else}
		<ul class="lineup">
			{#each data.channels as c (c.id)}
				<LineupRow
					channel={c}
					editable={admin}
					selected={selected.has(c.id)}
					selecting={selected.size > 0}
					onselect={(shift) => select(c.id, shift)}
					onpatch={(change) => patch(c, change)}
				/>
			{/each}
		</ul>
	{/if}

	{#if selected.size}
		<BulkBar
			label="Selected channels"
			count="{selected.size} channel{selected.size === 1 ? '' : 's'}"
			onClear={clear}
		>
			{#snippet actions()}
				<button class="btn btn-primary" disabled={busy} onclick={() => bulk('enable')}>
					Turn on
				</button>
				<button class="btn btn-quiet" disabled={busy} onclick={() => bulk('hide')}>Hide</button>
			{/snippet}
			{#snippet more()}
				<button role="menuitem" disabled={busy} onclick={() => bulk('favourite')}>
					Add to favourites
				</button>
				<button role="menuitem" disabled={busy} onclick={() => bulk('unfavourite')}>
					Remove from favourites
				</button>
				<hr />
				<button
					role="menuitem"
					onclick={() => (selected = new Set(data.channels.map((c) => c.id)))}
				>
					Select all {data.channels.length}
				</button>
			{/snippet}
		</BulkBar>
	{/if}
</div>

{#if sheet === 'filters'}
	<Modal title="Filter channels" onClose={() => (sheet = null)} width="420px" bottomSheet>
		<LineupFilterSelects filters={data.filters} facets={data.facets} onchange={go} />
	</Modal>
{:else if sheet === 'tuners'}
	<Modal title="Tuners" onClose={() => (sheet = null)} width="640px" bottomSheet>
		<TunersCard tuners={data.tuners} inUse={data.leases.in_use} bare />
	</Modal>
{/if}

<style>
	.body {
		padding-top: 4px;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 10px;
	}
	.search {
		position: relative;
		flex: 1 1 220px;
		max-width: 320px;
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
		width: 100%;
		min-height: 40px;
		padding-left: 36px;
		border-radius: var(--pill);
	}
	.lineup {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
		column-gap: 20px;
	}
	.empty h2 {
		color: var(--text-hi);
	}
	.narrow {
		display: none;
	}
	.active {
		color: var(--action);
	}
	@media (max-width: 699px) {
		.wide {
			display: none;
		}
		.narrow {
			display: inline-grid;
		}
		.search {
			max-width: none;
		}
	}
</style>
