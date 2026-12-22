<script lang="ts">
	import { bulkWanted, updateReadingData, wantBook } from '#lib/api/index.js';
	import type { Book, ReadingStatus } from '#lib/api/types.js';
	import AddTitleDialog from '#lib/library/AddTitleDialog.svelte';
	import BulkDeleteDialog from '#lib/library/BulkDeleteDialog.svelte';
	import { actOnEach } from '#lib/library/bulkRun.js';
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import { readingProgress } from '#lib/library/list/rails.js';
	import type { ListData } from '#lib/library/list/section.js';
	import { keepOrDelete, totalSize } from '#lib/library/list/usage.js';
	import { isActivelyWanted } from '#lib/media/status.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import BooksNav from './BooksNav.svelte';
	import DevicePicker from './DevicePicker.svelte';
	import { audiobooks, books } from './list.js';
	import ShelfPicker from './ShelfPicker.svelte';

	/** The Books and Audiobooks pages. */
	let { audio = false, data }: { audio?: boolean; data: ListData<Book> } = $props();

	let page = $state<LibraryPage<Book>>();
	let dialog = $state<{ kind: 'shelf' | 'devices' | 'delete'; items: Book[] } | null>(null);
	let adding = $state(false);
	let busy = $state(false);
	let progress = $state.raw(new Map<string, number>());

	$effect(() => {
		readingProgress(audio ? 'audiobook' : 'book').then(
			(p) => (progress = p),
			() => {}
		);
	});

	const base = $derived(audio ? audiobooks : books);
	const section = $derived({
		...base,
		tile: (b: Book, s: ListData<Book>['state']) => ({
			...base.tile(b, s),
			progress: progress.get(b.id) ?? null
		})
	});
	const noun = $derived(audio ? 'audiobook' : 'book');
	const plural = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`;

	async function act(
		items: Book[],
		run: (b: Book) => Promise<unknown>,
		done: (n: number) => string
	) {
		busy = true;
		await actOnEach(items, run, done);
		busy = false;
		await page?.changed();
	}
	const mark = (items: Book[], status: Exclude<ReadingStatus, null>, as: string) =>
		act(
			items,
			(b) => updateReadingData(b.id, { status }),
			(n) => `Marked ${plural(n)} ${as}`
		);

	async function unwant(b: Book) {
		const r = await bulkWanted('unwant', [{ kind: 'book', id: b.id }]);
		if (r.failed) throw new Error(r.results[0]?.error ?? 'It is still wanted');
	}
</script>

<LibraryPage
	bind:this={page}
	title={audio ? 'Audiobooks' : 'Books'}
	{section}
	{data}
	rails={audio ? 'audiobooks' : 'books'}
	updates="library_updated"
	subnav={audio ? undefined : subnav}
	add={auth.canManage
		? { label: audio ? 'Add an audiobook' : 'Add a book', run: () => (adding = true) }
		: undefined}
	note={(b) => keepOrDelete(b, audio ? 'Played' : 'Read')}
	detail={totalSize}
>
	{#snippet actions(items: Book[])}
		<button
			class="btn btn-quiet"
			disabled={busy}
			onclick={() => (dialog = { kind: 'shelf', items })}
		>
			Add to shelf
		</button>
		{#if auth.isAdmin}
			<button
				class="btn btn-danger"
				disabled={busy}
				onclick={() => (dialog = { kind: 'delete', items })}
			>
				Delete…
			</button>
		{/if}
	{/snippet}
	{#snippet more(items: Book[])}
		{const missing = $derived(
			items.filter((b) => b.is_in_library === false && !isActivelyWanted(b.want_status))
		)}
		{const chasing = $derived(items.filter((b) => isActivelyWanted(b.want_status)))}
		{#if !audio}
			<button role="menuitem" onclick={() => (dialog = { kind: 'devices', items })}>
				Send to devices…
			</button>
		{/if}
		<button role="menuitem" onclick={() => mark(items, 'finished', 'finished')}>
			Mark finished
		</button>
		<button role="menuitem" onclick={() => mark(items, 'want_to_read', 'as want to read')}>
			Mark want to read
		</button>
		{#if auth.canManage}
			<button
				role="menuitem"
				disabled={!missing.length}
				onclick={() =>
					act(
						missing,
						(b) => wantBook(b.id),
						(n) => `Looking for ${plural(n)}`
					)}
			>
				Want{missing.length ? ` ${missing.length}` : ''}
				{#if !missing.length}<span class="hint">
						Everything here is wanted or in the library
					</span>{/if}
			</button>
			<button
				role="menuitem"
				disabled={!chasing.length}
				onclick={() => act(chasing, unwant, (n) => `Stopped looking for ${plural(n)}`)}
			>
				Stop wanting{chasing.length ? ` ${chasing.length}` : ''}
				{#if !chasing.length}<span class="hint">None of these are wanted</span>{/if}
			</button>
		{/if}
	{/snippet}
	{#snippet empty()}
		<p>
			No {noun}s yet.{auth.canManage
				? ` Add one, or point a media folder at your ${noun}s in Settings.`
				: ''}
		</p>
	{/snippet}
</LibraryPage>

{#snippet subnav()}<BooksNav />{/snippet}

{#if adding}<AddTitleDialog mode="book" onClose={() => (adding = false)} />{/if}
{#if dialog?.kind === 'shelf'}
	<ShelfPicker
		bookIds={dialog.items.map((b) => b.id)}
		onClose={() => (dialog = null)}
		onDone={() => void page?.changed()}
	/>
{:else if dialog?.kind === 'devices'}
	<DevicePicker bookIds={dialog.items.map((b) => b.id)} onClose={() => (dialog = null)} />
{:else if dialog?.kind === 'delete'}
	<BulkDeleteDialog
		kind="book"
		{noun}
		titles={dialog.items}
		onDeleted={(ids) => void page?.removed(ids)}
		onClose={() => (dialog = null)}
	/>
{/if}
