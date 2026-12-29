<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { skipBook, wantBook } from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import { wantChoices } from './authorBooks.js';

	let { book }: { book: Book } = $props();

	let busy = $state(false);
	const choices = $derived(wantChoices(book));

	async function choose(want: boolean) {
		busy = true;
		try {
			await (want ? wantBook(book.id) : skipBook(book.id));
			toasts.show(want ? `Added ${book.title} to Wanted` : `Skipped ${book.title}`);
			await invalidateAll();
		} catch (e) {
			toasts.error(want ? 'Could not add to Wanted' : 'Could not skip the book', e);
		} finally {
			busy = false;
		}
	}
</script>

{#if choices.length}
	<div class="btns">
		{#if choices.includes('want')}<button
				class="btn btn-quiet btn-sm"
				disabled={busy}
				aria-label="Want {book.title}"
				onclick={() => choose(true)}
			>
				Want
			</button>{/if}
		{#if choices.includes('skip')}<button
				class="btn btn-ghost btn-sm"
				disabled={busy}
				aria-label="Skip {book.title}"
				onclick={() => choose(false)}
			>
				Skip
			</button>{:else}<span class="muted">Skipped</span>{/if}
	</div>
{/if}

<style>
	.btns {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 8px;
	}
	.btns > * {
		flex: 1;
		min-width: 0;
		padding-inline: 4px;
		text-align: center;
		font-size: var(--fs-sm);
	}
</style>
