<script lang="ts">
	import type { Book } from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';

	/** What can be made from an ebook's text: shared by the book and the audiobook Manage tabs. */
	let {
		book,
		status,
		extracting,
		onextract
	}: {
		book: Book;
		status: { has_ebook_segments: boolean; full_cast_available: boolean };
		extracting: boolean;
		onextract: () => void;
	} = $props();
</script>

<div class="row">
	<span>
		<strong>Ebook text</strong><span class="muted small block">
			{status.has_ebook_segments ? 'Extracted.' : 'Needed for a full-cast version.'}
		</span>
	</span>
	{#if !status.has_ebook_segments}
		<button class="btn btn-quiet btn-sm" disabled={extracting} onclick={onextract}>
			{extracting ? 'Extracting' : 'Extract'}
		</button>
	{/if}
</div>
{#if auth.isAdmin && status.full_cast_available}
	<div class="row">
		<span>
			<strong>Full cast</strong><span class="muted small block">
				{status.has_ebook_segments
					? 'A voice for every character, made from the ebook.'
					: 'Extract the ebook text first.'}
			</span>
		</span>
		{#if status.has_ebook_segments}<a
				class="btn btn-quiet btn-sm"
				href={route('/audiobooks/[id]/cast', { id: book.id })}
			>
				Open
			</a>{/if}
	</div>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.block {
		display: block;
	}
</style>
