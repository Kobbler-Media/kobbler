<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import * as api from '#lib/api/index.js';
	import type { AudioTrackFile } from '#lib/api/audiobooks.js';
	import { toasts } from '@koblibs/ui';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { byFileName, moveItem, offersNameSort, sameOrder } from './fileOrder.js';
	import { formatClock } from './timeline.js';

	let { bookId, files }: { bookId: string; files: AudioTrackFile[] } = $props();

	let draft = $state<AudioTrackFile[] | null>(null);
	let history = $state<AudioTrackFile[][]>([]);
	let dragging = $state<number | null>(null);
	let over = $state<number | null>(null);
	let saving = $state(false);
	let said = $state('');
	let list = $state<HTMLUListElement>();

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
		dragging = over = null;
	}

	async function move(from: number, to: number, focus?: 'up' | 'down') {
		if (!draft || to < 0 || to >= draft.length || from === to) return;
		const f = draft[from];
		history = [...history, draft];
		draft = moveItem(draft, from, to);
		said = `${f.file_name}, ${to + 1} of ${draft.length}`;
		if (!focus) return;
		await tick();
		const row = list?.querySelector<HTMLElement>(`[data-id="${f.id}"]`);
		const btn =
			row?.querySelector<HTMLButtonElement>(`[data-move="${focus}"]:not(:disabled)`) ??
			row?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)');
		btn?.focus();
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

	function drop(to: number) {
		if (dragging !== null) void move(dragging, to);
		dragging = over = null;
	}
</script>

{#if outOfNameOrder && !draft}
	<p class="hint small">
		<span class="muted">These files play in a different order from their names.</span>
		<button class="btn btn-quiet btn-sm" onclick={() => start(named)}>Sort by file name</button>
	</p>
{/if}

<ul class="files" class:editing={!!draft} bind:this={list}>
	{#each shown as f, i (f.id)}
		<li
			data-id={f.id}
			class:dragging={dragging === i}
			class:over={over === i && dragging !== i}
			draggable={draft ? 'true' : undefined}
			ondragstart={(e) => {
				dragging = i;
				e.dataTransfer?.setData('text/plain', f.id);
			}}
			ondragover={(e) => {
				if (dragging === null) return;
				e.preventDefault();
				over = i;
			}}
			ondrop={(e) => {
				e.preventDefault();
				drop(i);
			}}
			ondragend={() => (dragging = over = null)}
		>
			{#if draft}<span class="grip" aria-hidden="true"><GripVertical size={18} /></span>{/if}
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
			{#if draft}
				<button
					class="icon-btn"
					data-move="up"
					aria-label="Move {f.file_name} up"
					disabled={i === 0}
					onclick={() => move(i, i - 1, 'up')}
				>
					<ArrowUp size={18} />
				</button>
				<button
					class="icon-btn"
					data-move="down"
					aria-label="Move {f.file_name} down"
					disabled={i === shown.length - 1}
					onclick={() => move(i, i + 1, 'down')}
				>
					<ArrowDown size={18} />
				</button>
			{/if}
		</li>
	{/each}
</ul>
<p class="sr-only" aria-live="polite">{said}</p>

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
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-height: 260px;
		overflow-y: auto;
	}
	.files.editing {
		max-height: 420px;
		gap: 2px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		border-radius: var(--r2);
	}
	.editing li {
		padding-left: 4px;
		background: var(--elev2);
	}
	li.dragging {
		opacity: 0.5;
	}
	li.over {
		box-shadow: inset 0 2px 0 var(--action);
	}
	.grip {
		display: inline-grid;
		color: var(--text-lo);
		cursor: grab;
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
