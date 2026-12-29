<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Download from '@lucide/svelte/icons/download';
	import * as api from '#lib/api/index.js';
	import type { Book, BookFileInfo, MediaRoot } from '#lib/api/index.js';
	import { ManageCard, Confirm, toasts, errorText } from '@koblibs/ui';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import MoveToTitle from '#lib/library/MoveToTitle.svelte';
	import { authorNames } from '../tiles.js';

	let {
		book,
		canSearchReleases,
		onReleases
	}: { book: Book; canSearchReleases: boolean; onReleases: () => void } = $props();

	let files = $state<BookFileInfo[] | null>(null);
	let loadError = $state('');
	let deleting = $state<BookFileInfo | null>(null);
	let moving = $state<BookFileInfo | null>(null);
	let replacing = $state<BookFileInfo | null>(null);
	let rejecting = $state(false);
	const downloaded = $derived(files?.some((f) => f.source_type === 'kobload') ?? false);
	let roots = $state<MediaRoot[]>([]);
	let rootId = $state('');
	let busy = $state(false);

	async function load() {
		try {
			files = (await api.getBookFiles(book.id)).files;
		} catch (e) {
			loadError = errorText(e, 'Could not load files.');
		}
	}

	onMount(() => {
		void load();
		if (book.is_in_library !== false && !book.media_root_id) {
			api.listMediaRoots().then(
				(r) => (roots = r.filter((x) => x.media_type === 'book' && x.enabled)),
				(e) => toasts.error('Could not load media roots', e)
			);
		}
	});

	const SOURCE: Record<string, string> = {
		kobload: 'Downloaded',
		calibre_plugin: 'Sent from Calibre',
		manual_upload: 'Uploaded'
	};

	async function moveToRoot() {
		busy = true;
		try {
			const r = await api.moveBookToMediaRoot(book.id, rootId);
			if (r.errors.length)
				toasts.error(`Moved ${r.moved_files} files, ${r.errors.length} failed: ${r.errors[0]}`);
			else toasts.show(`Moved ${r.moved_files} ${r.moved_files === 1 ? 'file' : 'files'}`);
			await invalidateAll();
			await load();
		} catch (e) {
			toasts.error('Could not move the book', e);
		} finally {
			busy = false;
		}
	}
</script>

<ManageCard title="Files">
	{#if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if files === null}
		<p class="muted">Loading files…</p>
	{:else if files.length === 0}
		<p class="muted">No files on disk.</p>
	{:else}
		<ul class="files">
			{#each files as f (f.id)}
				<li>
					<div class="info">
						<div class="path" title={f.file_path}>{f.file_path}</div>
						<div class="muted small">
							{joinMeta(
								f.format.toUpperCase(),
								formatBytes(f.size_bytes),
								SOURCE[f.source_type] ?? null,
								f.source_metadata?.release_title,
								f.available ? null : 'missing on disk'
							)}
						</div>
					</div>
					<div class="btns">
						{#if f.available}
							<a
								class="icon-btn"
								href={api.getBookFileUrl(book.id, f.format)}
								download={f.filename}
								aria-label="Download {f.format.toUpperCase()}"
							>
								<Download size={18} />
							</a>
						{/if}
						<button class="btn btn-quiet btn-sm" onclick={() => (moving = f)}>Move…</button>
						{#if auth.isAdmin}
							{#if canSearchReleases}<button
									class="btn btn-quiet btn-sm"
									onclick={() => (replacing = f)}
								>
									Replace…
								</button>{/if}
							<button class="btn btn-quiet btn-sm danger-text" onclick={() => (deleting = f)}>
								Delete
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	{#if downloaded && canSearchReleases}
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (rejecting = true)}>
				Reject this download…
			</button>
		</div>
	{/if}
	{#if roots.length}
		<div class="root">
			<p class="muted small">This book is not in a media root.</p>
			<div class="btns">
				<select class="select" bind:value={rootId} aria-label="Media root">
					<option value="" disabled>Choose a media root</option>
					{#each roots as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
				</select>
				<button class="btn btn-quiet btn-sm" disabled={!rootId || busy} onclick={moveToRoot}>
					{busy ? 'Moving…' : 'Move'}
				</button>
			</div>
		</div>
	{/if}
</ManageCard>

{#if deleting}
	{const f = $derived(deleting)}
	<Confirm
		title="Delete this {f.format.toUpperCase()} file?"
		message={`${f.file_path} will be deleted from disk. This can't be undone.`}
		confirmLabel="Delete file"
		onCancel={() => (deleting = null)}
		onConfirm={async () => {
			await api.deleteBookFile(book.id, f.id);
			deleting = null;
			toasts.show('File deleted');
			await invalidateAll();
			await load();
		}}
	/>
{/if}

{#if replacing}
	{const f = $derived(replacing)}
	<Confirm
		title="Replace this {f.format.toUpperCase()} file?"
		message="The file is deleted, this release is remembered as bad, and kobbler searches for a different one."
		confirmLabel="Replace file"
		onCancel={() => (replacing = null)}
		onConfirm={async () => {
			await api.replaceFile('book', book.id, f.id);
			replacing = null;
			toasts.show('File removed. Searching for a replacement.');
			await invalidateAll();
			await load();
		}}
	/>
{/if}

{#if rejecting}
	<Confirm
		title="Reject this download?"
		message="The release is remembered as bad so it isn't grabbed again. Then pick another release."
		confirmLabel="Reject"
		danger={false}
		onCancel={() => (rejecting = false)}
		onConfirm={async () => {
			await api.rejectDownload('book', book.id);
			rejecting = false;
			toasts.show('Download rejected');
			onReleases();
			await invalidateAll();
		}}
	/>
{/if}

{#if moving}
	{const f = $derived(moving)}
	<MoveToTitle
		title="Move this {f.format.toUpperCase()} file to another book"
		hint="Use this when a file was matched to the wrong book."
		placeholder="Search by title or author"
		find={async (q) =>
			(await api.getBooks({ search: q, limit: 20 })).items
				.filter((b) => b.id !== book.id)
				.map((b) => ({ id: b.id, title: b.title, detail: authorNames(b) }))}
		move={async (t) => {
			await api.moveBookFile(book.id, f.id, t.id);
			toasts.show(`Moved the ${f.format.toUpperCase()} file to ${t.title}`);
			await invalidateAll();
			await load();
		}}
		onClose={() => (moving = null)}
	/>
{/if}

<style>
	.files {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.files li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.info {
		min-width: 0;
		flex: 1 1 220px;
	}
	.path {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		direction: rtl;
		text-align: left;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.btns {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.danger-text {
		color: var(--err);
	}
	.err {
		color: var(--err);
	}
	.root {
		margin-top: 16px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.root .select {
		width: auto;
		flex: 1;
	}
</style>
