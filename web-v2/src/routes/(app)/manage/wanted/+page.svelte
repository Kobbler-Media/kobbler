<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import * as api from '#lib/api/index.js';
	import type { WantedBulkAction } from '#lib/api/wanted.js';
	import type { KobloadDownloadEvent } from '#lib/api/types.js';
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import Segmented from '#lib/manage/Segmented.svelte';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import WantedItem from '#lib/manage/WantedItem.svelte';
	import WantedMatches from '#lib/manage/WantedMatches.svelte';
	import Endless from '#lib/ui/Endless.svelte';
	import { toggleSelection } from '#lib/library/selection.js';
	import { BulkBar, Confirm, EmptyState, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { applyEvent } from '#lib/manage/downloads.js';
	import {
		KINDS,
		STATES,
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
	const PAGE = 60;

	const kind = $derived((page.url.searchParams.get('kind') as KindFilter) || 'all');
	const status = $derived((page.url.searchParams.get('status') as StateFilter) || 'all');
	let q = $state(page.url.searchParams.get('q') ?? '');
	let open = $state<string | null>(null);
	let busy = $state(false);
	let picked = $state.raw<ReadonlySet<string>>(new Set());
	let anchor: string | null = null;
	let stopping = $state<WantedRow | null>(null);
	let cancelling = $state(false);
	let byHand = $state<WantedRow | null>(null);
	let downloads = $derived(data.downloads);

	const rows = $derived(withDownloads(data.entries.map(toRow), downloads));
	const shown = $derived(filterRows(rows, kind, status, q));
	const counts = $derived(stateCounts(rows, kind, q));
	const kinds = $derived(kindCounts(rows));
	const chosen = $derived(rows.filter((r) => picked.has(r.key)));
	const selecting = $derived(chosen.length > 0);
	const allShown = $derived(shown.every((r) => picked.has(r.key)));
	// Rows are drawn a screenful or two at a time; a changed filter starts again at the top.
	let limit = $derived.by(() => {
		void [kind, status, q];
		return PAGE;
	});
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
		clearTimeout(typing);
		off('wanted_status_updated', live);
		for (const k of downloadEvents) off(k, onDownload);
		offReconnect(resync);
	});

	let typing: ReturnType<typeof setTimeout> | undefined;
	function onType() {
		clearTimeout(typing);
		typing = setTimeout(() => void setQuery({ q: q.trim() }), 300);
	}

	function toggle(r: WantedRow, shift: boolean) {
		open = null;
		picked = toggleSelection(
			picked,
			shown.map((x) => x.key),
			r.key,
			anchor,
			shift
		);
		anchor = r.key;
	}

	const pickShown = () => (picked = new Set([...picked, ...shown.map((r) => r.key)]));
	const clear = () => (picked = new Set());

	async function run(action: WantedBulkAction, list: WantedRow[]) {
		busy = true;
		try {
			const res = await api.bulkWanted(
				action,
				list.map((r) => ({ kind: r.kind, id: r.id }))
			);
			const t = bulkToast(action, res);
			toasts.show(t.message, { kind: t.bad ? 'error' : 'info' });
			const acted = new Set(list.map((r) => r.key));
			picked = new Set([...picked].filter((k) => !acted.has(k)));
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
	<ManageHeader title="Wanted" />

	<div class="filters">
		<Segmented
			label="Kind"
			value={kind}
			onchange={(k) => setQuery({ kind: k === 'all' ? null : k })}
			options={KINDS.map((k) => ({ ...k, count: kinds[k.id] }))}
		/>
		<div class="narrow">
			<input
				class="input"
				type="search"
				placeholder="Title or author"
				bind:value={q}
				oninput={onType}
				aria-label="Filter wanted items"
			/>
			<select
				class="select"
				aria-label="Status"
				value={status}
				onchange={(e) => {
					const s = e.currentTarget.value;
					void setQuery({ status: s === 'all' ? null : s });
				}}
			>
				{#each STATES as s (s.id)}<option value={s.id}>{s.label} ({counts[s.id]})</option>{/each}
			</select>
		</div>
	</div>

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
			{#each shown.slice(0, limit) as r (r.key)}
				<WantedItem
					row={r}
					{selecting}
					picked={picked.has(r.key)}
					onToggle={(shift) => toggle(r, shift)}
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
		<Endless done={limit >= shown.length} more={() => void (limit += PAGE)} />
	{/if}

	{#if selecting}
		<BulkBar
			label="Selected wanted items"
			count="{plural(chosen.length, 'item')} selected"
			detail={breakdown(chosen)}
			onClear={clear}
		>
			{#snippet actions()}
				<button class="btn btn-primary" disabled={busy} onclick={() => run('search', chosen)}>
					Search now
				</button>
				<button class="btn btn-quiet" disabled={busy} onclick={() => run('unwant', chosen)}>
					Unwant
				</button>
				<button class="btn btn-ghost wide-only" disabled={allShown} onclick={pickShown}>
					Select all {shown.length}
				</button>
			{/snippet}
			{#snippet more()}
				<button role="menuitem" class="phone-only" disabled={allShown} onclick={pickShown}>
					Select all {shown.length}
				</button>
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
	{const r = $derived(stopping)}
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
	{const list = $derived(chosen.filter((r) => r.state === 'downloading'))}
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
	{const r = $derived(byHand)}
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
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		align-items: center;
		justify-content: space-between;
	}
	.narrow {
		display: flex;
		gap: 8px;
		flex: 0 1 480px;
	}
	.narrow .input {
		flex: 1 1 0;
		min-width: 0;
	}
	.narrow .select {
		flex: 0 0 auto;
		width: auto;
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
	.page :global(.phone-only) {
		display: none;
	}
	@media (max-width: 699px) {
		.filters > :global(*) {
			min-width: 0;
			flex: 1 1 100%;
		}
		.list {
			margin-top: 10px;
		}
		.page :global(.wide-only) {
			display: none;
		}
		.page :global(.phone-only) {
			display: flex;
		}
	}
</style>
