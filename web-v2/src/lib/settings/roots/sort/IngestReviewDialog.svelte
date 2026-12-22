<script lang="ts">
	import { Modal, toasts, StatusPill, Tabs, errorText } from '@koblibs/ui';
	import ImageUp from '@lucide/svelte/icons/image-up';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import IngestEditForm from '#lib/manage/IngestEditForm.svelte';
	import MetadataMatch from '#lib/manage/MetadataMatch.svelte';
	import { byline, displayTitle, ingestPill } from '#lib/manage/ingest.js';
	import { stamp } from '#lib/manage/time.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import Art from '#lib/ui/Art.svelte';

	/** Fix a pushed-in book's details and cover before it is added. */
	let {
		id,
		onclose,
		onchanged,
		onadd
	}: { id: string; onclose: () => void; onchanged: () => void; onadd: (b: Book) => void } =
		$props();

	let b = $state<Book | null>(null);
	let error = $state('');
	let tab = $state('find');
	let coverKey = $state(0);
	let busy = $state(false);
	let coverInput = $state<HTMLInputElement>();

	async function load() {
		try {
			b = await api.getIngestQueueItem(id);
		} catch (e) {
			error = errorText(e, 'Could not load it.');
		}
	}
	$effect(() => {
		void id;
		void load();
	});

	async function act(fn: () => Promise<unknown>, done: string, failed: string) {
		busy = true;
		try {
			await fn();
			toasts.show(done);
			await load();
			onchanged();
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = false;
		}
	}

	async function cover(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || !b) return;
		const item = b;
		await act(
			() => api.uploadIngestCover(item.id, file),
			'Cover updated',
			'Could not upload the cover'
		);
		coverKey++;
	}

	const coverSrc = $derived(
		b?.cover_url ? `${b.cover_url}${b.cover_url.includes('?') ? '&' : '?'}v=${coverKey}` : null
	);
	const open = $derived(!!b && b.ingest_status !== 'rejected' && b.ingest_status !== 'approved');
</script>

<Modal title="Check before adding" onClose={() => !busy && onclose()} width="880px" sheet>
	{#if error}
		<p class="err" role="alert">{error}</p>
	{:else if !b}
		<p class="muted">Loading…</p>
	{:else}
		{const item = $derived(b)}
		{const sp = $derived(ingestPill(item.ingest_status))}
		<div class="head">
			<div class="cover">
				<Art
					src={coverSrc}
					alt="Cover of {displayTitle(item)}"
					seed={displayTitle(item)}
					ratio="2 / 3"
				/>
				<button
					type="button"
					class="btn btn-quiet btn-sm"
					disabled={busy}
					onclick={() => coverInput?.click()}
				>
					<ImageUp size={16} /> Change cover
				</button>
				<input
					bind:this={coverInput}
					class="sr-only"
					type="file"
					accept="image/jpeg,image/png,image/webp"
					onchange={cover}
				/>
			</div>
			<div class="info">
				<StatusPill label={sp.label} tone={sp.tone} />
				<h2>{displayTitle(item)}</h2>
				{#if byline(item)}<p class="by">{byline(item)}</p>{/if}
				{#if item.ingest_info?.conversion_error}<p class="err">
						{item.ingest_info.conversion_error}
					</p>{/if}
				<p class="muted small">
					{joinMeta(
						item.ingest_info?.source_format.toUpperCase(),
						formatBytes(item.ingest_info?.file_size),
						`arrived ${stamp(item.created_at)}`
					)}
					{#if item.ingest_info?.update_target_book_id}
						· Replaces a book already in the library{/if}
				</p>
				<div class="acts">
					{#if open}
						<button
							type="button"
							class="btn btn-primary"
							disabled={busy}
							onclick={() => onadd(item)}
						>
							Add to the library
						</button>
						<button
							type="button"
							class="btn btn-ghost"
							disabled={busy}
							onclick={() =>
								act(() => api.rejectIngestItem(item.id), 'Rejected', 'Could not reject')}
						>
							Reject
						</button>
					{:else if item.ingest_status === 'rejected'}
						<button
							type="button"
							class="btn btn-primary"
							disabled={busy}
							onclick={() =>
								act(
									() => api.restoreIngestQueueItem(item.id),
									'Back in To sort',
									'Could not restore'
								)}
						>
							Restore
						</button>
					{/if}
					<button
						type="button"
						class="btn btn-quiet"
						disabled={busy}
						onclick={() =>
							act(
								() => api.extractIngestMetadata(item.id),
								'Reading the file again',
								'Could not re-read the file'
							)}
					>
						Re-read the file
					</button>
				</div>
			</div>
		</div>
		<Tabs
			label="Fix the details"
			bind:value={tab}
			tabs={[
				{ id: 'find', label: 'Find the right details' },
				{ id: 'edit', label: 'Edit by hand' }
			]}
		/>
		<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
			{#if tab === 'find'}
				<p class="muted small">
					Search the metadata providers and pick the match. Title, authors, series, cover and
					description are copied onto this book.
				</p>
				<MetadataMatch
					{item}
					onApplied={async (t) => {
						toasts.show(`Applied details from ${t}`);
						coverKey++;
						await load();
						onchanged();
					}}
				/>
			{:else}
				<IngestEditForm
					{item}
					onSaved={async () => {
						toasts.show('Details saved');
						await load();
						onchanged();
					}}
				/>
			{/if}
		</div>
	{/if}
</Modal>

<style>
	.head {
		display: grid;
		grid-template-columns: 160px minmax(0, 1fr);
		gap: 24px;
		margin-bottom: 16px;
	}
	.cover {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.cover :global(.art) {
		border-radius: var(--r2);
	}
	.info {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		min-width: 0;
	}
	h2 {
		font-size: var(--fs-xl);
		margin: 0;
	}
	.by {
		margin: 0;
		color: var(--text-md);
	}
	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}
	.err {
		color: var(--err);
		margin: 0;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}
	.panel {
		padding-top: 12px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.panel :global(.tabs),
	:global(.tabs) {
		padding: 0;
	}
	@media (max-width: 599px) {
		.head {
			grid-template-columns: 1fr;
		}
		.cover {
			max-width: 160px;
		}
	}
</style>
