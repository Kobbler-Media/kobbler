<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import { ManageCard, toasts } from '@koblibs/ui';
	import Art from '#lib/ui/Art.svelte';
	import { bookCover } from '../tiles.js';

	let { book }: { book: Book } = $props();

	let url = $state('');
	let busy = $state('');
	let input: HTMLInputElement;

	async function run(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not change the cover', e);
		} finally {
			busy = '';
		}
	}

	function upload(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (f) void run('upload', () => api.uploadBookCover(book.id, f), 'Cover uploaded');
		input.value = '';
	}
</script>

<ManageCard title="Cover">
	<div class="row">
		<div class="thumb">
			<Art src={bookCover(book)} alt="Current cover" ratio="2 / 3" seed={book.title} />
		</div>
		<div class="col">
			<input
				bind:this={input}
				type="file"
				accept="image/jpeg,image/png,image/webp"
				class="sr-only"
				id="cover-file"
				onchange={upload}
			/>
			<div class="btns">
				<label class="btn btn-quiet btn-sm" for="cover-file" aria-disabled={!!busy}>
					{busy === 'upload' ? 'Uploading…' : 'Upload an image'}
				</label>
				{#if book.extracted_cover_url}
					<button
						class="btn btn-quiet btn-sm"
						disabled={!!busy}
						onclick={() =>
							run(
								'extracted',
								() => api.useExtractedCover(book.id),
								'Using the cover from the book file'
							)}
					>
						Use the cover from the file
					</button>
				{/if}
			</div>
			<form
				onsubmit={(e) => {
					e.preventDefault();
					const u = url.trim();
					if (u)
						void run('url', () => api.setCoverFromUrl(book.id, u), 'Cover downloaded').then(
							() => (url = '')
						);
				}}
			>
				<input
					class="input"
					type="url"
					bind:value={url}
					placeholder="https://… image address"
					aria-label="Cover image address"
				/>
				<button class="btn btn-quiet btn-sm" type="submit" disabled={!!busy || !url.trim()}>
					{busy === 'url' ? 'Fetching…' : 'Use'}
				</button>
			</form>
		</div>
	</div>
</ManageCard>

<style>
	.row {
		display: flex;
		gap: 16px;
		align-items: flex-start;
	}
	.thumb {
		width: 84px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.col {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	label.btn {
		cursor: pointer;
	}
	.sr-only:focus-visible + .btns label {
		outline: 2px solid var(--action);
	}
	form {
		display: flex;
		gap: 8px;
	}
</style>
