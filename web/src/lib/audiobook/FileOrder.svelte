<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { AudioTrackFile } from '#lib/api/audiobooks.js';
	import { toasts } from '@koblibs/ui';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import ReorderList from '#lib/ui/ReorderList.svelte';
	import { byFileName, moveItem, offersNameSort, sameOrder } from './fileOrder.js';
	import { formatClock } from './timeline.js';

	let { bookId, files }: { bookId: string; files: AudioTrackFile[] } = $props();

	let draft = $state<AudioTrackFile[] | null>(null);
	let history = $state<AudioTrackFile[][]>([]);
	let saving = $state(false);

	const named = $derived(byFileName(files));
	const outOfNameOrder = $derived(offersNameSort(files));
	const shown = $derived(draft ?? files);
	const changed = $derived(!!draft && !sameOrder(draft, files));

	function start(from: AudioTrackFile[]) {
		draft = [...from];
		history = from === files ? [] : [files];
	}

	function stop() {
		draft = null;
		history = [];
	}

	function move(from: number, to: number) {
		if (!draft) return;
		history = [...history, draft];
		draft = moveItem(draft, from, to);
	}

	function undo() {
		const prev = history.at(-1);
		if (!prev) return;
		history = history.slice(0, -1);
		draft = prev;
	}

	async function save(order: AudioTrackFile[], message: string, before: AudioTrackFile[] | null) {
		saving = true;
		try {
			await api.setAudioFileOrder(
				bookId,
				order.map((f) => f.id)
			);
			stop();
			await invalidateAll();
			toasts.show(
				message,
				before
					? { action: { label: 'Undo', run: () => void save(before, 'Order put back', null) } }
					: {}
			);
		} catch (e) {
			toasts.error('Could not save the order', e);
		} finally {
			saving = false;
		}
	}
</script>

{#if outOfNameOrder && !draft}
	<p class="hint small">
		<span class="muted">These files play in a different order from their names.</span>
		<button class="btn btn-quiet btn-sm" onclick={() => start(named)}>Sort by file name</button>
	</p>
{/if}

<div class={['files', { editing: !!draft }]}>
	<ReorderList items={shown} name={(f) => f.file_name} editing={!!draft} onmove={move}>
		{#snippet row(f)}
			<span class="name">
				<span class="path" title={f.file_name}>{f.file_name}</span>
				<span class="muted small">
					{joinMeta(
						f.format,
						formatBytes(f.file_size),
						f.duration_seconds ? formatClock(f.duration_seconds) : null,
						f.available ? null : 'missing on disk'
					)}
				</span>
			</span>
		{/snippet}
	</ReorderList>
</div>

{#if draft}
	<div class="btns">
		<button
			class="btn btn-primary btn-sm"
			disabled={!changed || saving}
			onclick={() => draft && save(draft, 'Play order saved', files)}
		>
			{saving ? 'Saving' : 'Save order'}
		</button>
		<button class="btn btn-quiet btn-sm" disabled={!history.length || saving} onclick={undo}>
			Undo
		</button>
		{#if !sameOrder(draft, named)}<button
				class="btn btn-quiet btn-sm"
				disabled={saving}
				onclick={() => draft && start(named)}
			>
				Sort by file name
			</button>{/if}
		<button class="btn btn-quiet btn-sm" disabled={saving} onclick={stop}>Cancel</button>
	</div>
{:else if files.length > 1}
	<div class="btns">
		<button class="btn btn-quiet btn-sm" onclick={() => start(files)}>Change order</button>
	</div>
{/if}

<style>
	.files {
		max-height: 260px;
		overflow-y: auto;
	}
	.files.editing {
		max-height: 420px;
	}
	.name {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.path {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.hint {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
</style>
