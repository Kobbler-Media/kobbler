<script lang="ts">
	import { onDestroy } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import * as api from '#lib/api/index.js';
	import type { WantedBulkAction } from '#lib/api/wanted.js';
	import type { KobloadDownloadEvent } from '#lib/api/types.js';
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import Segmented from '#lib/manage/Segmented.svelte';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import WantedItem from '#lib/manage/WantedItem.svelte';
	import WantedMatches from '#lib/manage/WantedMatches.svelte';
	import { BulkBar, Confirm, EmptyState, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { applyEvent } from '#lib/manage/downloads.js';
	import {
		KINDS,
		STATES,
		banner,
		breakdown,
		bulkToast,
		cancelSummary,
		filterRows,
		kindCounts,
		plural,
		stateCounts,
		toRow,
		withDownloads,
		type KindFilter,
		type StateFilter,
		type WantedRow
	} from '#lib/manage/wanted.js';
	import { setQuery } from '#lib/manage/query.js';
	import { formatBytes } from '#lib/media/format.js';
	import { on, onDebounced, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';

	let { data } = $props();

	const kind = $derived((page.url.searchParams.get('kind') as KindFilter) || 'all');
	const status = $derived((page.url.searchParams.get('status') as StateFilter) || 'all');
	let q = $state('');
	let open = $state<string | null>(null);
	let busy = $state(false);
	let selecting = $state(false);
	const picked = new SvelteSet<string>();
	let stopping = $state<WantedRow | null>(null);
	let cancelling = $state(false);
	let byHand = $state<WantedRow | null>(null);
	let downloads = $derived(data.downloads);

	const rows = $derived(withDownloads(data.entries.map(toRow), downloads));
	const shown = $derived(filterRows(rows, kind, status, q));
	const counts = $derived(stateCounts(rows, kind, q));
	const kinds = $derived(kindCounts(rows));
	const chosen = $derived(rows.filter((r) => picked.has(r.key)));
	const allShown = $derived(shown.length > 0 && shown.every((r) => picked.has(r.key)));
	const bannerView = $derived(banner(chosen.length, shown.length, kind, status, allShown));
	const busyCount = $derived(rows.filter((r) => r.state === 'downloading').length);
	const cancel = $derived(cancelSummary(chosen));
	const cancelHint = $derived(
		cancel.count
			? [
					plural(cancel.count, 'download'),
					cancel.fetched ? `${formatBytes(cancel.fetched)} fetched so far` : ''
				]
					.filter(Boolean)
					.join(', ')
			: 'Nothing selected is downloading'
	);
	const single = $derived(chosen.length === 1 && chosen[0].kind !== 'tv_season' ? chosen[0] : null);

	const live = onDebounced('wanted_status_updated', () => void invalidateAll(), 800, 5000);
	const onDownload = (e: KobloadDownloadEvent) => (downloads = applyEvent(downloads, e));
	const downloadEvents = [
		'kobload_download_snapshot',
		'kobload_download_created',
		'kobload_download_updated'
	] as const;
	for (const k of downloadEvents) on(k, onDownload);
	const resync = onReconnect(() => void invalidateAll());
	onDestroy(() => {
		off('wanted_status_updated', live);
		for (const k of downloadEvents) off(k, onDownload);
		offReconnect(resync);
	});

	function startSelecting(r?: WantedRow) {
		selecting = true;
		open = null;
		if (r) picked.add(r.key);
	}

	function stopSelecting() {
		selecting = false;
		picked.clear();
	}

	function toggle(r: WantedRow) {
		if (picked.has(r.key)) picked.delete(r.key);
		else picked.add(r.key);
	}

	function pickShown() {
		for (const r of shown) {
			if (allShown) picked.delete(r.key);
			else picked.add(r.key);
		}
	}

	async function run(action: WantedBulkAction, list: WantedRow[]) {
		busy = true;
		try {
			const res = await api.bulkWanted(
				action,
				list.map((r) => ({ kind: r.kind, id: r.id }))
			);
			const t = bulkToast(action, res);
			toasts.show(t.message, { kind: t.bad ? 'error' : 'info' });
			for (const r of list) picked.delete(r.key);
			if (action !== 'search') await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = false;
		}
	}

	function cancelMessage(n: number, fetched: number) {
		const lost = fetched
			? `The ${formatBytes(fetched)} fetched so far is thrown away and `
			: 'The ';
		return `${lost}${n === 1 ? 'release is' : 'releases are'} skipped next time. ${n === 1 ? 'It stays' : 'They stay'} wanted, so kobbler keeps looking for another copy.`;
	}

	async function searchOne(r: WantedRow) {
		busy = true;
		try {
			await api.searchWantedNow(r.id);
			toasts.show(`Searching for ${r.title}`);
		} catch (e) {
			toasts.error('Could not start a search', e);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Wanted · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title="Wanted">
		{#snippet actions()}
			{#if selecting}
				<button class="btn btn-primary" onclick={stopSelecting}>Done selecting</button>
			{:else}
				<button class="btn btn-quiet" onclick={() => startSelecting()} disabled={!rows.length}>
					<ListChecks size={18} /> Select
				</button>
			{/if}
		{/snippet}
	</ManageHeader>
	<p class="summary">{plural(rows.length, 'thing')} wanted · {busyCount} downloading now</p>

	<div class="filters">
		<Segmented
			label="Kind"
			value={kind}
			onchange={(k) => setQuery({ kind: k === 'all' ? null : k })}
			options={KINDS.map((k) => ({ ...k, count: kinds[k.id] }))}
		/>
		<input
			class="input search"
			type="search"
			placeholder="Filter by title or author"
			bind:value={q}
			aria-label="Filter wanted items"
		/>
	</div>
	<Segmented
		label="Status"
		value={status}
		onchange={(s) => setQuery({ status: s === 'all' ? null : s })}
		options={STATES.map((s) => ({ ...s, count: counts[s.id] }))}
	/>

	{#if selecting && shown.length > 1}
		<div class="banner" role="status">
			<span>{bannerView.text}</span>
			<button class="btn btn-ghost" onclick={pickShown}>{bannerView.action}</button>
		</div>
	{/if}

	{#if shown.length === 0}
		<div class="none">
			{#if q || kind !== 'all' || status !== 'all'}
				<EmptyState
					title="Nothing matches"
					detail="Clear the filter or pick another kind or status."
				/>
			{:else}
				<EmptyState
					title="Nothing is wanted right now"
					detail="Want a movie, show or book from its page and it shows up here until it arrives."
				/>
			{/if}
		</div>
	{:else}
		<ul class="list" aria-label="Wanted">
			{#each shown as r (r.key)}
				<WantedItem
					row={r}
					{selecting}
					picked={picked.has(r.key)}
					onToggle={() => toggle(r)}
					onLongPress={() => startSelecting(r)}
				>
					{#snippet actions()}
						<button
							class="btn btn-quiet btn-sm wide-only"
							disabled={busy}
							onclick={() => searchOne(r)}
						>
							Search now
						</button>
						<MoreMenu label="More for {r.title}">
							<button
								role="menuitem"
								class="phone-only"
								disabled={busy}
								onclick={() => searchOne(r)}
							>
								Search now
							</button>
							<button role="menuitem" onclick={() => (open = open === r.key ? null : r.key)}>
								{open === r.key ? 'Hide matches' : 'Show matches and held releases'}
							</button>
							{#if r.kind !== 'tv_season'}
								<button role="menuitem" onclick={() => (byHand = r)}>Search by hand…</button>
							{/if}
							<hr />
							<button role="menuitem" class="danger" onclick={() => (stopping = r)}>
								Stop looking for it…
							</button>
						</MoreMenu>
					{/snippet}
					{#if open === r.key && !selecting}
						<WantedMatches id={r.id} onGrabbed={() => toasts.show(`Grabbing ${r.title}`)} />
					{/if}
				</WantedItem>
			{/each}
		</ul>
	{/if}

	{#if selecting && chosen.length}
		<BulkBar
			label="Selected wanted items"
			count="{plural(chosen.length, 'item')} selected"
			detail={breakdown(chosen)}
			onClear={() => picked.clear()}
		>
			{#snippet actions()}
				<button class="btn btn-primary" disabled={busy} onclick={() => run('search', chosen)}>
					Search now
				</button>
				<button class="btn btn-quiet" disabled={busy} onclick={() => run('unwant', chosen)}>
					Unwant
				</button>
			{/snippet}
			{#snippet more()}
				<button role="menuitem" disabled={!single} onclick={() => (byHand = single)}>
					Search by hand<span class="hint">
						{single ? 'Pick a release yourself' : 'Select one movie or book to pick a release'}
					</span>
				</button>
				<hr />
				<button
					role="menuitem"
					class="danger"
					disabled={!cancel.count || busy}
					onclick={() => (cancelling = true)}
				>
					Cancel downloads…<span class="hint">{cancelHint}</span>
				</button>
			{/snippet}
		</BulkBar>
	{/if}
</div>

{#if stopping}
	{@const r = stopping}
	<Confirm
		title="Stop looking for {r.title}?"
		message="It comes off the wanted list and Kobload stops searching. You can want it again from its page."
		confirmLabel="Stop looking"
		onCancel={() => (stopping = null)}
		onConfirm={async () => {
			await run('unwant', [r]);
			stopping = null;
		}}
	/>
{/if}

{#if cancelling}
	{@const list = chosen.filter((r) => r.state === 'downloading')}
	<Confirm
		title="Cancel {plural(list.length, 'download')}?"
		message={cancelMessage(list.length, cancel.fetched)}
		confirmLabel="Cancel {plural(list.length, 'download')}"
		cancelLabel="Keep downloading"
		onCancel={() => (cancelling = false)}
		onConfirm={async () => {
			await run('cancel', list);
			cancelling = false;
		}}
	/>
{/if}

{#if byHand}
	{@const r = byHand}
	<ReleaseDialog
		entityTitle={r.title}
		scopeLabel={r.kind === 'movie' ? 'movie' : 'book'}
		searchFn={(query, scope) =>
			r.kind === 'movie'
				? api.searchMovieReleases(r.id, query, scope)
				: api.searchBookReleases(r.id, query, scope)}
		smartSearchFn={() =>
			r.kind === 'movie' ? api.searchMovieReleases(r.id) : api.searchBookReleases(r.id)}
		queueFn={async (release, source) => {
			const body = release as unknown as Record<string, unknown>;
			if (r.kind === 'movie') await api.queueMovieRelease(r.id, body, source);
			else await api.queueBookRelease(r.id, body, source);
			await invalidateAll();
		}}
		onClose={() => (byHand = null)}
	/>
{/if}

<style>
	.summary {
		margin: -8px 0 16px;
		color: var(--text-lo);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
	}
	.search {
		max-width: 320px;
	}
	.banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		margin-top: 16px;
		padding: 6px 6px 6px 16px;
		border-radius: var(--r3);
		background: color-mix(in srgb, var(--action) 14%, var(--elev1));
	}
	.banner span {
		flex: 1 1 260px;
	}
	.none {
		margin-top: 16px;
	}
	.list {
		list-style: none;
		margin: 16px 0 0;
		padding: 0;
		border-top: 1px solid var(--line-soft);
	}
	.list :global(.phone-only) {
		display: none;
	}
	@media (max-width: 699px) {
		.list :global(.wide-only) {
			display: none;
		}
		.list :global(.phone-only) {
			display: flex;
		}
		.search {
			max-width: none;
			flex: 1 1 100%;
		}
	}
</style>
