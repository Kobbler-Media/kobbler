<script lang="ts">
	import BookmarkPlus from '@lucide/svelte/icons/bookmark-plus';
	import X from '@lucide/svelte/icons/x';
	import {
		createBookmark,
		deleteBookmark,
		listBookmarks,
		type AudiobookBookmark
	} from '#lib/api/audiobooks.js';
	import { toasts, errorText } from '@koblibs/ui';
	import { formatClock } from './timeline.js';

	let {
		bookId,
		here,
		globalFor,
		onjump
	}: {
		bookId: string;
		/** The playing position when this book is the one playing. */
		here: { fileId: string; seconds: number } | null;
		globalFor: (fileId: string | null, seconds: number) => number;
		onjump: (b: AudiobookBookmark) => void;
	} = $props();

	let items = $state<AudiobookBookmark[]>([]);
	let loadError = $state('');
	let note = $state('');
	let adding = $state(false);
	let busy = $state(false);

	async function load() {
		loadError = '';
		try {
			items = (await listBookmarks(bookId)).sort(
				(a, b) =>
					globalFor(a.audiobook_file_id, a.position_seconds) -
					globalFor(b.audiobook_file_id, b.position_seconds)
			);
		} catch (e) {
			loadError = errorText(e, 'Could not load bookmarks.');
		}
	}

	$effect(() => {
		void bookId;
		void load();
	});

	async function add() {
		if (!here) return;
		busy = true;
		try {
			await createBookmark(bookId, {
				file_id: here.fileId,
				position_seconds: here.seconds,
				note: note.trim() || undefined
			});
			note = '';
			adding = false;
			toasts.show('Bookmark added');
			await load();
		} catch (e) {
			toasts.error('Could not add the bookmark', e);
		} finally {
			busy = false;
		}
	}

	async function remove(b: AudiobookBookmark) {
		try {
			await deleteBookmark(bookId, b.id);
			items = items.filter((x) => x.id !== b.id);
		} catch (e) {
			toasts.error('Could not delete the bookmark', e);
		}
	}
</script>

<div class="bookmarks">
	{#if here}
		{#if adding}
			<form
				class="add"
				onsubmit={(e) => {
					e.preventDefault();
					void add();
				}}
			>
				<!-- svelte-ignore a11y_autofocus -->
				<input
					class="input"
					placeholder="Note (optional)"
					aria-label="Bookmark note"
					bind:value={note}
					autofocus
				/>
				<button class="btn btn-primary btn-sm" disabled={busy}>
					Save at {formatClock(globalFor(here.fileId, here.seconds))}
				</button>
				<button type="button" class="btn btn-quiet btn-sm" onclick={() => (adding = false)}>
					Cancel
				</button>
			</form>
		{:else}
			<button class="btn btn-quiet btn-sm" onclick={() => (adding = true)}>
				<BookmarkPlus size={16} /> Add bookmark here
			</button>
		{/if}
	{:else}
		<p class="muted hint">Start listening to add a bookmark at the current spot.</p>
	{/if}

	{#if loadError}
		<p class="err" role="alert">
			{loadError} <button class="link" onclick={load}>Try again</button>
		</p>
	{:else if items.length === 0}
		<p class="muted">No bookmarks yet.</p>
	{:else}
		<ul>
			{#each items as b (b.id)}
				<li>
					<button class="row" onclick={() => onjump(b)}>
						<span class="time">
							{formatClock(globalFor(b.audiobook_file_id, b.position_seconds))}
						</span>
						<span class="note">{b.note || 'Bookmark'}</span>
					</button>
					<button
						class="icon-btn"
						aria-label="Delete bookmark at {formatClock(
							globalFor(b.audiobook_file_id, b.position_seconds)
						)}"
						onclick={() => remove(b)}
					>
						<X size={18} />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.bookmarks {
		display: flex;
		flex-direction: column;
		gap: 12px;
		align-items: flex-start;
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		width: 100%;
	}
	.add .input {
		flex: 1 1 220px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.row {
		flex: 1;
		min-width: 0;
		display: flex;
		gap: 14px;
		align-items: center;
		min-height: 48px;
		padding: 0 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	.row:hover {
		background: var(--elev1);
	}
	.time {
		color: var(--action);
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		flex: none;
	}
	.note {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.err {
		color: var(--err);
	}
	.link {
		color: var(--action);
		font-weight: 600;
	}
	.hint {
		font-size: var(--fs-sm);
	}
</style>
