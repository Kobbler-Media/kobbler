<script lang="ts">
	import BookOpen from '@lucide/svelte/icons/book-open';
	import { getReaderProgress } from '#lib/api/books.js';
	import { getSyncPosition, type SyncPositionResult } from '#lib/api/index.js';

	let {
		bookId,
		current,
		globalFor,
		onlisten
	}: {
		bookId: string;
		current: number;
		globalFor: (fileId: string | null, seconds: number) => number;
		onlisten: (at: { fileId: string; seconds: number }) => void;
	} = $props();

	let offer = $state<SyncPositionResult | null>(null);
	let dismissed = $state(false);

	// Best effort: the offer only appears when the ebook has a saved place the
	// server can map onto the audio, so a failure here just means no offer.
	$effect(() => {
		const id = bookId;
		offer = null;
		dismissed = false;
		getReaderProgress(id)
			.then((p) => (p.cfi ? getSyncPosition(id, { from: 'ebook', cfi: p.cfi }) : null))
			.then((r) => {
				if (id === bookId && r?.file_id && r.seconds != null) offer = r;
			})
			.catch(() => {});
	});

	const show = $derived(
		!dismissed &&
			offer?.file_id &&
			offer.seconds != null &&
			Math.abs(globalFor(offer.file_id, offer.seconds) - current) > 30
	);
</script>

{#if show && offer}
	<aside class="offer" aria-label="Continue from the ebook">
		<BookOpen size={20} />
		<div class="text">
			<strong>You read to a different place in the ebook.</strong>
			{#if offer.text_snippet}<span class="muted">"{offer.text_snippet}"</span>{/if}
		</div>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (dismissed = true)}>Not now</button>
			<button
				class="btn btn-primary btn-sm"
				onclick={() => {
					dismissed = true;
					onlisten({ fileId: offer!.file_id!, seconds: offer!.seconds! });
				}}
			>
				Listen from there
			</button>
		</div>
	</aside>
{/if}

<style>
	.offer {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 12px 16px;
		margin: 0 var(--gutter, 16px) 20px;
		padding: 14px 18px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.text {
		flex: 1 1 260px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.text .muted {
		font-size: var(--fs-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.btns {
		display: flex;
		gap: 8px;
	}
</style>
