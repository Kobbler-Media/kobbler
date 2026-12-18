<script lang="ts">
	import { formatBytes } from '#lib/media/format.js';

	let {
		count,
		bytes,
		noun,
		onSelectAll,
		onClear,
		onDelete,
		onDone
	}: {
		count: number;
		bytes: number;
		noun: string;
		onSelectAll: () => void;
		onClear: () => void;
		onDelete: () => void;
		onDone: () => void;
	} = $props();
</script>

<div class="bar" role="toolbar" aria-label="Selection">
	<strong>{count} {noun}{count === 1 ? '' : 's'} selected</strong>
	{#if bytes}<span class="muted">{formatBytes(bytes)}</span>{/if}
	<span class="grow"></span>
	<button class="btn btn-quiet btn-sm" onclick={onSelectAll}>Select all shown</button>
	<button class="btn btn-quiet btn-sm" onclick={onClear} disabled={!count}>Clear</button>
	<button class="btn btn-danger btn-sm" onclick={onDelete} disabled={!count}>Delete…</button>
	<button class="btn btn-ghost btn-sm" onclick={onDone}>Done</button>
</div>

<style>
	.bar {
		position: sticky;
		top: calc(var(--topbar-h) + 8px);
		z-index: 2;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 12px;
		padding: 10px 14px;
		margin-bottom: 16px;
		border-radius: var(--r3);
		background: var(--elev2);
		box-shadow: var(--shadow-lift);
	}
	.grow {
		flex: 1;
	}
</style>
