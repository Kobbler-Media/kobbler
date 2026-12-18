<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import { getMediaRootInbox, type InboxItem, type ManualCandidate } from '#lib/api/media-roots.js';
	import type { JobEvent, MediaRoot } from '#lib/api/types.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { toasts, BulkBar, EmptyState, errorText } from '@koblibs/ui';
	import Art from '#lib/ui/Art.svelte';
	import { link } from '#lib/shell/link.js';
	import { isBookType, plural, suggestedQuery } from '../detail/labels.js';
	import { addFiles, lookAgain, skipFiles } from './actions.js';
	import AudioInbox from './AudioInbox.svelte';
	import FileRow from './FileRow.svelte';
	import Filters from './Filters.svelte';
	import PlaceDialog from './PlaceDialog.svelte';
	import ShowCard from './ShowCard.svelte';
	import SortIdentify from './SortIdentify.svelte';
	import {
		asManual,
		filterCounts,
		markDuplicates,
		showGroups,
		toRow,
		type SortKind,
		type SortRow
	} from './inbox.js';
	import { inOrder, tap } from './selection.js';

	let { root, onchanged }: { root: MediaRoot; onchanged: (remaining: number) => void } = $props();

	let items = $state<InboxItem[] | null>(null);
	let loadError = $state('');
	let filter = $state<SortKind | 'all'>('all');
	let sel = $state<string[]>([]);
	let anchor = $state<string | null>(null);
	let run = $state(false);
	let open = $state('');
	let identifying = $state<{ ids: string[]; label: string; query: string } | null>(null);
	let placing = $state<{ rows: SortRow[]; show: ManualCandidate | null } | null>(null);

	const tv = $derived(root.media_type === 'tv');
	const audio = $derived(root.media_type === 'audiobook');
	const rows = $derived(markDuplicates((items ?? []).map((i) => toRow(i, root.path))));
	const filters = $derived(filterCounts(rows));
	const shown = $derived(rows.filter((r) => filter === 'all' || r.kind === filter));
	const groups = $derived(tv ? showGroups(shown) : []);
	const order = $derived(
		tv
			? groups.flatMap((g) => g.rows.filter((r) => r.kind !== 'dupe').map((r) => r.id))
			: shown.map((r) => r.id)
	);
	const ready = $derived(rows.filter((r) => r.kind === 'ready'));
	const selRows = $derived(
		inOrder(sel, order)
			.map((id) => rows.find((r) => r.id === id)!)
			.filter(Boolean)
	);

	async function load() {
		try {
			const r = await getMediaRootInbox(root.id);
			items = r.items;
			loadError = '';
			sel = sel.filter((id) => r.items.some((i) => i.id === id));
			if (filter !== 'all' && !rows.some((x) => x.kind === filter)) filter = 'all';
			onchanged(r.total);
		} catch (e) {
			loadError = errorText(e, 'Could not load the files.');
		}
	}

	$effect(() => {
		void root.id;
		void load();
	});

	const onJob = onDebounced(
		'job',
		(e: JobEvent) => {
			if (e.status === 'completed' || e.status === 'failed') void load();
		},
		800
	);
	onDestroy(() => off('job', onJob));

	async function act(fn: () => Promise<string>, failed: string) {
		try {
			toasts.show(await fn());
		} catch (e) {
			toasts.error(failed, e);
		}
		sel = [];
		await Promise.all([load(), invalidateAll()]);
	}

	function tick(id: string, e: MouseEvent) {
		const r = tap(sel, id, order, anchor, run || e.shiftKey);
		sel = r.sel;
		anchor = r.anchor;
		run = false;
	}

	function tapRow(id: string, e: MouseEvent) {
		if (sel.length) tick(id, e);
		else open = open === id ? '' : id;
	}

	function showOf(rs: SortRow[]): ManualCandidate | null {
		const c = rs.find((r) => r.titleKey && r.kind !== 'none')?.item.candidate;
		return c ? asManual(c) : null;
	}

	function identify(rs: SortRow[]) {
		const first = rs[0];
		identifying = {
			ids: rs.map((r) => r.id),
			label: rs.length === 1 ? first.item.file_name : `the folder ${first.folder || root.name}`,
			query:
				first.item.candidate?.title ?? suggestedQuery(root.media_type, first.item.interpretation)
		};
	}

	function these() {
		if (tv) placing = { rows: selRows, show: showOf(selRows) };
		else identify(selRows);
	}

	const selWord = $derived(sel.length === 1 ? 'file' : 'files');
	const empty = $derived(items !== null && !rows.length);
</script>

{#if loadError}
	<p class="err" role="alert">Could not load the files: {loadError}</p>
{:else if items === null}
	<p class="muted">Loading…</p>
{:else}
	{#if isBookType(root.media_type)}
		<p class="muted sent">
			Books sent in by upload, the Calibre plugin or downloads wait in <a
				href={link('/manage/sort/sent-in')}
			>
				Sent in
			</a>.
		</p>
	{/if}

	{#if audio}
		{#if rows.length}
			<AudioInbox {root} {rows} onchanged={() => void Promise.all([load(), invalidateAll()])} />
		{/if}
	{:else if rows.length}
		<div class="tools">
			<Filters {filters} value={filter} onpick={(f) => (filter = f)} />
			{#if ready.length}
				<button
					type="button"
					class="btn btn-primary"
					onclick={() => act(() => addFiles(ready.map((r) => r.id)), 'Could not add the files')}
				>
					Add {plural(ready.length, 'ready file')}
				</button>
			{/if}
		</div>

		<div class="layout" class:tv>
			{#if tv && groups.length > 1}
				<aside class="batch" aria-label="Shows in this batch">
					<span class="cap">In this batch</span>
					{#each groups as g (g.key)}
						<a href="#show-{g.key}" class="g">
							<span class="mini" class:unplaced={g.unplaced}>
								{#if !g.unplaced}<Art src={g.art} alt="" seed={g.title} ratio="2/3" />{/if}
							</span>
							<span class="gt">
								<strong>{g.unplaced ? "Couldn't place" : g.title}</strong><span class="muted">
									{plural(g.rows.length, 'file')}
								</span>
							</span>
						</a>
					{/each}
					<p class="tip">
						Shift-click a second file to select the run between. Click a file to see why it went
						where it did.
					</p>
				</aside>
			{/if}

			<div class="main">
				{#if tv}
					{#each groups as g (g.key)}
						<div id="show-{g.key}">
							<ShowCard
								group={g}
								selected={sel}
								{open}
								ontick={tick}
								ontap={tapRow}
								onadd={(rs) =>
									act(() => addFiles(rs.map((r) => r.id)), 'Could not add the episodes')}
								onselectall={(rs) =>
									(sel = rs.every((r) => sel.includes(r.id))
										? sel.filter((id) => !rs.some((r) => r.id === id))
										: [...new Set([...sel, ...rs.map((r) => r.id)])])}
								onchange={(r) => (placing = { rows: [r], show: showOf([r]) })}
								onskip={(rs) => act(() => skipFiles(rs.map((r) => r.id)), 'Could not skip')}
								onkeep={(_, drop) =>
									act(() => skipFiles(drop.map((r) => r.id)), 'Could not skip the other file')}
								onfind={identify}
							/>
						</div>
					{/each}
				{:else}
					<div class="flat">
						{#each shown as r (r.id)}
							{@const c = r.item.candidate}
							<div class="item">
								<span class="art">
									<Art
										src={c?.poster_url ?? c?.cover_url}
										alt=""
										seed={c?.title ?? r.item.file_name}
										ratio="2/3"
									/>
								</span>
								<div class="fr">
									<FileRow
										row={r}
										title={c && r.kind !== 'none'
											? `${c.title}${c.year ? ` (${c.year})` : ''}`
											: r.item.file_name}
										sub={c && r.kind !== 'none'
											? r.item.file_path.slice(root.path.length).replace(/^\//, '')
											: r.why}
										selected={sel.includes(r.id)}
										open={open === r.id}
										ontick={(e) => tick(r.id, e)}
										ontap={(e) => tapRow(r.id, e)}
									>
										{#snippet actions()}
											{#if r.kind === 'ready' || r.kind === 'check'}
												<button
													type="button"
													class="btn btn-primary btn-sm"
													onclick={() => act(() => addFiles([r.id]), 'Could not add')}
												>
													Add
												</button>
											{/if}
											<button
												type="button"
												class="btn btn-quiet btn-sm"
												onclick={() => identify([r])}
											>
												{r.kind === 'none'
													? 'Find it'
													: r.kind === 'check'
														? 'Pick one'
														: 'Not this'}
											</button>
											<button
												type="button"
												class="btn btn-ghost btn-sm"
												onclick={() => act(() => skipFiles([r.id]), 'Could not skip')}
											>
												Skip this file
											</button>
										{/snippet}
									</FileRow>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		{#if sel.length}
			<div class="bar-wrap">
				<BulkBar
					label="Selected files"
					count="{sel.length} {selWord} selected"
					detail={run ? 'Now tap the last file' : undefined}
					onClear={() => (sel = [])}
				>
					{#snippet actions()}
						<button type="button" class="btn btn-primary" onclick={these}>These are…</button>
						<button
							type="button"
							class="btn btn-quiet"
							onclick={() => act(() => skipFiles([...sel]), 'Could not skip')}
						>
							Skip these
						</button>
					{/snippet}
					{#snippet more()}
						<button role="menuitem" type="button" onclick={() => (run = true)}>
							Select a run<span class="hint">Then tap the last file</span>
						</button>
						<button role="menuitem" type="button" onclick={() => (sel = [...order])}>
							Select all {order.length} in view
						</button>
						<button
							role="menuitem"
							type="button"
							onclick={() =>
								act(
									() => addFiles(sel.filter((id) => rows.find((r) => r.id === id)?.item.candidate)),
									'Could not add'
								)}
						>
							Add as suggested
						</button>
						<button
							role="menuitem"
							type="button"
							onclick={() => act(() => lookAgain([...sel]), 'Could not start a new search')}
						>
							Look again with a new search
						</button>
					{/snippet}
				</BulkBar>
			</div>
		{/if}
	{/if}

	{#if empty}
		<EmptyState title="All sorted" detail="New files land here after the next scan." />
	{/if}
{/if}

{#if identifying}
	<SortIdentify
		{root}
		fileIds={identifying.ids}
		label={identifying.label}
		query={identifying.query}
		onclose={() => (identifying = null)}
		ondone={() => {
			identifying = null;
			sel = [];
			void Promise.all([load(), invalidateAll()]);
		}}
	/>
{/if}
{#if placing}
	<PlaceDialog
		rows={placing.rows}
		show={placing.show}
		onclose={() => (placing = null)}
		ondone={() => {
			placing = null;
			sel = [];
			void load();
		}}
	/>
{/if}

<style>
	.tools {
		position: sticky;
		top: var(--topbar-h);
		z-index: var(--z-content);
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 6px 0 10px;
		background: var(--bg);
	}
	.tools :global(.filters) {
		flex: 1;
	}
	.layout {
		display: flex;
		gap: 28px;
		align-items: flex-start;
	}
	.batch {
		flex: 0 0 260px;
		position: sticky;
		top: calc(var(--topbar-h) + 64px);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.cap {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
		padding: 0 8px 6px;
	}
	.g {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px;
		border-radius: var(--r2);
		color: var(--text-hi);
	}
	.g:hover {
		background: var(--elev1);
	}
	.mini {
		width: 28px;
		flex: none;
		border-radius: 4px;
		overflow: hidden;
	}
	.mini.unplaced {
		height: 42px;
		border: 1px dashed var(--text-xlo);
	}
	.gt {
		display: flex;
		flex-direction: column;
		min-width: 0;
		font-size: var(--fs-sm);
	}
	.tip {
		margin: 14px 0 0;
		padding: 14px;
		border-radius: var(--r3);
		background: var(--elev1);
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.main {
		flex: 1;
		min-width: 0;
		max-width: 1040px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.flat {
		border-radius: var(--r4);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.item {
		display: flex;
		align-items: flex-start;
	}
	.item:first-child :global(.file) {
		border-top: 0;
	}
	.item .art {
		width: 40px;
		flex: none;
		margin: 10px 0 10px 12px;
		border-radius: 4px;
		overflow: hidden;
	}
	.fr {
		flex: 1;
		min-width: 0;
	}
	.item + .item {
		border-top: 1px solid var(--line-soft);
	}
	.item :global(.file) {
		border-top: 0;
	}
	.bar-wrap {
		position: sticky;
		bottom: 0;
		z-index: var(--z-menu);
	}
	.err {
		color: var(--err);
	}
	.sent {
		margin: 0;
	}
	.sent a {
		color: var(--action);
		font-weight: 600;
	}
	@media (max-width: 1023px) {
		.batch {
			display: none;
		}
	}
	@media (max-width: 699px) {
		.tools {
			flex-wrap: wrap;
		}
		.tools .btn {
			width: 100%;
		}
	}
</style>
