<script lang="ts">
	import type { Snippet } from 'svelte';
	import { addToWatchlist, bulkUpdateShowWatchState } from '#lib/api/index.js';
	import type { TvShow } from '#lib/api/types.js';
	import BulkDeleteDialog from '#lib/library/BulkDeleteDialog.svelte';
	import { actOnEach } from '#lib/library/bulkRun.js';
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import type { RailKind } from '#lib/library/list/rails.js';
	import type { ListData, Section } from '#lib/library/list/section.js';
	import { keepOrDelete, totalSize } from '#lib/library/list/usage.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import type { ShowKind } from './kind.js';
	import ShowWantDialog from './ShowWantDialog.svelte';

	let {
		data,
		kind,
		section,
		rails,
		empty: emptyText,
		add
	}: {
		data: ListData<TvShow>;
		kind: ShowKind;
		section: Section<TvShow>;
		rails: RailKind;
		empty: string;
		/** The dialog that adds one. */
		add: Snippet<[close: () => void]>;
	} = $props();
	let page = $state<LibraryPage<TvShow>>();
	let adding = $state(false);
	let deleting = $state<TvShow[] | null>(null);
	let wanting = $state<TvShow[] | null>(null);
	let busy = $state(false);

	const plural = (n: number) => `${n} ${kind.show}${n === 1 ? '' : 's'}`;

	async function act(
		items: TvShow[],
		run: (s: TvShow) => Promise<unknown>,
		done: (n: number) => string
	) {
		busy = true;
		await actOnEach(items, run, done);
		busy = false;
		await page?.changed();
	}
	const watched = (items: TvShow[], on: boolean) =>
		act(
			items,
			(s) => bulkUpdateShowWatchState(s.id, on),
			(n) => `Marked ${plural(n)} ${on ? 'watched' : 'not watched'}`
		);
</script>

<LibraryPage
	bind:this={page}
	title={kind.section}
	{section}
	{data}
	{rails}
	updates="tv_show_updated"
	add={auth.canManage ? { label: `Add a ${kind.show}`, run: () => (adding = true) } : undefined}
	note={(s) => keepOrDelete(s)}
	detail={totalSize}
>
	{#snippet actions(items: TvShow[])}
		<button class="btn btn-quiet" disabled={busy} onclick={() => watched(items, true)}>
			Mark watched
		</button>
		{#if auth.isAdmin}
			<button class="btn btn-danger" disabled={busy} onclick={() => (deleting = items)}>
				Delete…
			</button>
		{/if}
	{/snippet}
	{#snippet more(items: TvShow[])}
		<button role="menuitem" onclick={() => watched(items, false)}>Mark not watched</button>
		<button
			role="menuitem"
			onclick={() =>
				act(
					items,
					(s) => addToWatchlist('show', s.id),
					(n) => `Added ${plural(n)} to your watchlist`
				)}
		>
			Add to watchlist
		</button>
		{#if auth.canManage}
			<button role="menuitem" onclick={() => (wanting = items)}>
				Want or stop wanting…
				<span class="hint">Which {kind.episode}s to look for, and in what quality</span>
			</button>
		{/if}
	{/snippet}
	{#snippet empty()}<p>{emptyText}</p>{/snippet}
</LibraryPage>

{#if adding}{@render add(() => (adding = false))}{/if}
{#if wanting}
	<ShowWantDialog
		{kind}
		shows={wanting}
		onClose={() => (wanting = null)}
		ondone={() => void page?.changed()}
	/>
{/if}
{#if deleting}
	<BulkDeleteDialog
		kind="show"
		noun={kind.show}
		titles={deleting}
		onDeleted={(ids) => void page?.removed(ids)}
		onClose={() => (deleting = null)}
	/>
{/if}
