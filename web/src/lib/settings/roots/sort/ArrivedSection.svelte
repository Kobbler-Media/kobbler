<script lang="ts">
	import { onDestroy } from 'svelte';
	import Upload from '@lucide/svelte/icons/upload';
	import * as api from '#lib/api/index.js';
	import type { Book, IngestQueueGroup } from '#lib/api/types.js';
	import ApproveDialog from '#lib/manage/ApproveDialog.svelte';
	import { approveEach, byline, displayTitle, primary } from '#lib/manage/ingest.js';
	import { ago } from '#lib/manage/time.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { toasts, BulkBar, Confirm } from '@koblibs/ui';
	import Art from '#lib/ui/Art.svelte';
	import { plural } from '../detail/labels.js';
	import IngestReviewDialog from './IngestReviewDialog.svelte';
	import Tick from './Tick.svelte';

	/** `open` is the one to start on, from a link to it. */
	let { oncount, open = null }: { oncount?: (n: number) => void; open?: string | null } = $props();

	let waiting = $state<IngestQueueGroup[]>([]);
	let rejected = $state<IngestQueueGroup[]>([]);
	let showRejected = $state(false);
	let sel = $state<string[]>([]);
	// svelte-ignore state_referenced_locally
	let reviewing = $state<string | null>(open);
	let approving = $state<Book[] | null>(null);
	let rejecting = $state(false);
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement>();

	async function load() {
		try {
			const [w, r] = await Promise.all([
				api.listIngestQueue({ status: 'waiting', limit: 500 }),
				api.listIngestQueue({ status: 'rejected', limit: 500 })
			]);
			waiting = w.groups;
			rejected = r.groups;
			sel = sel.filter((id) => waiting.some((g) => primary(g).id === id));
			oncount?.(w.total_groups);
		} catch (err) {
			toasts.error('Could not load the books that arrived', err);
		}
	}
	$effect(() => {
		void load();
	});
	const live = onDebounced('ingest_queue', () => void load(), 600, 4000);
	onDestroy(() => off('ingest_queue', live));

	async function act(fn: () => Promise<unknown>, done: string, failed: string) {
		busy = true;
		try {
			await fn();
			toasts.show(done);
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = false;
			await load();
		}
	}

	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		for (const f of files)
			await act(() => api.uploadIngestBook(f), `Uploaded ${f.name}`, `Could not upload ${f.name}`);
	}

	const list = $derived(showRejected ? rejected : waiting);
	// A row holds every format of one file; rejecting the row rejects them all.
	const allFiles = (gs: IngestQueueGroup[], ids: string[]) =>
		gs.filter((g) => ids.includes(primary(g).id)).flatMap((g) => g.items.map((i) => i.id));
	const books = (ids: string[]) => waiting.map(primary).filter((b) => ids.includes(b.id));
	const toggle = (id: string) =>
		(sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
	const accept = '.epub,.mobi,.azw,.azw3,.pdf,.cbz,.cbr,.fb2,.kepub,.m4b,.mp3,.m4a';
</script>

<section class="arrived" aria-label="Books sent in">
	<div class="head">
		<div>
			<p class="muted">
				Uploads, the Calibre plugin, downloads and finished full-cast renders. Check the details,
				then add them to the library.
			</p>
		</div>
		<div class="tools">
			{#if rejected.length}
				<button
					type="button"
					class="btn btn-quiet btn-sm"
					aria-pressed={showRejected}
					onclick={() => (showRejected = !showRejected)}
				>
					{showRejected ? 'Back to waiting' : `Rejected · ${rejected.length}`}
				</button>
			{/if}
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() => fileInput?.click()}
			>
				<Upload size={16} /> Upload
			</button>
			<input
				bind:this={fileInput}
				class="sr-only"
				type="file"
				multiple
				{accept}
				onchange={upload}
			/>
		</div>
	</div>

	{#if list.length}
		<ul class="list">
			{#each list as g (g.primary_item_id)}
				{const b = $derived(primary(g))}
				<li class={{ on: sel.includes(b.id) }}>
					{#if !showRejected}<Tick
							on={sel.includes(b.id)}
							label="Select {displayTitle(b)}"
							onclick={() => toggle(b.id)}
						/>{/if}
					<button type="button" class="main" onclick={() => (reviewing = b.id)}>
						<span class="cover">
							<Art src={b.cover_url} alt="" seed={displayTitle(b)} ratio="2/3" />
						</span>
						<span class="t">
							<strong>{displayTitle(b)}</strong>
							<span class="muted">
								{joinMeta(
									byline(b),
									g.formats.join(', '),
									formatBytes(b.ingest_info?.file_size),
									ago(b.created_at)
								)}
							</span>
							{#if b.ingest_status === 'error'}<span class="err">
									{b.ingest_info?.conversion_error ?? 'Could not read this file'}
								</span>{/if}
						</span>
					</button>
					<div class="acts">
						{#if showRejected}
							<button
								type="button"
								class="btn btn-quiet btn-sm"
								disabled={busy}
								onclick={() =>
									act(
										() => Promise.all(g.items.map((i) => api.restoreIngestQueueItem(i.id))),
										'Back in Sent in',
										'Could not restore'
									)}
							>
								Restore
							</button>
						{:else}
							<button type="button" class="btn btn-quiet btn-sm" onclick={() => (reviewing = b.id)}>
								Check details
							</button>
							{#if b.ingest_status !== 'error'}<button
									type="button"
									class="btn btn-ghost btn-sm"
									disabled={busy}
									onclick={() => (approving = [b])}
								>
									Add
								</button>{/if}
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else if showRejected}
		<p class="muted none">Nothing rejected.</p>
	{:else}
		<p class="muted none">Nothing sent in is waiting.</p>
	{/if}

	{#if sel.length}
		<div class="bar-wrap">
			<BulkBar
				label="Selected books"
				count="{plural(sel.length, 'book')} selected"
				onClear={() => (sel = [])}
			>
				{#snippet actions()}
					<button
						type="button"
						class="btn btn-primary"
						disabled={busy}
						onclick={() => (approving = books(sel))}
					>
						Add selected
					</button>
					<button
						type="button"
						class="btn btn-quiet"
						disabled={busy}
						onclick={() => (rejecting = true)}
					>
						Reject
					</button>
				{/snippet}
			</BulkBar>
		</div>
	{/if}
</section>

{#if reviewing}
	<IngestReviewDialog
		id={reviewing}
		onclose={() => (reviewing = null)}
		onchanged={() => void load()}
		onadd={(b) => {
			reviewing = null;
			approving = [b];
		}}
	/>
{/if}

{#if approving}
	{const items = $derived(approving)}
	<ApproveDialog
		title={items.length === 1 ? displayTitle(items[0]) : plural(items.length, 'book')}
		onClose={() => (approving = null)}
		onApprove={async (opts) => {
			const r = await approveEach(
				items.map((b) => b.id),
				(id) => api.approveIngestItem(id, opts)
			);
			approving = null;
			if (r.added) toasts.show(`Added ${plural(r.added, 'book')}`);
			if (r.failed.length)
				toasts.error(`Could not add ${plural(r.failed.length, 'book')}; they are still selected`);
			sel = r.failed;
			await load();
		}}
	/>
{/if}

{#if rejecting}
	<Confirm
		title="Reject {plural(sel.length, 'book')}?"
		message="They move to Rejected, where you can restore them. The same file isn't offered again."
		confirmLabel="Reject"
		onCancel={() => (rejecting = false)}
		onConfirm={async () => {
			const n = sel.length;
			await api.batchRejectIngestItems(allFiles(waiting, sel));
			rejecting = false;
			sel = [];
			toasts.show(`Rejected ${plural(n, 'book')}`);
			await load();
		}}
	/>
{/if}

<style>
	.arrived {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 28px;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 8px 16px;
	}
	.head p {
		margin: 0;
	}
	.tools {
		display: flex;
		gap: 8px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-radius: var(--r4);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	li {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 6px 12px 6px 6px;
		border-top: 1px solid var(--line-soft);
	}
	li:first-child {
		border-top: 0;
	}
	li.on {
		background: color-mix(in srgb, var(--action) 8%, transparent);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		text-align: left;
		padding: 4px 0;
	}
	.cover {
		width: 40px;
		flex: none;
		border-radius: 4px;
		overflow: hidden;
	}
	.t {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: var(--fs-sm);
	}
	.t strong {
		font-size: var(--fs-md);
	}
	.err {
		color: var(--err);
	}
	.acts {
		display: flex;
		gap: 6px;
		flex: none;
	}
	.none {
		margin: 0;
	}
	.bar-wrap {
		position: sticky;
		bottom: 0;
		z-index: var(--z-menu);
	}
	@media (max-width: 699px) {
		li {
			flex-wrap: wrap;
		}
		.acts {
			width: 100%;
			padding-left: 48px;
		}
	}
</style>
