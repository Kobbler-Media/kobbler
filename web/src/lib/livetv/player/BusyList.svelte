<script lang="ts">
	import ChannelRow from './ChannelRow.svelte';
	import type { LiveRow } from './liveRows.js';

	/** The channels the tuners are on: joining one takes no tuner. */
	let {
		rows,
		current,
		now,
		onpick
	}: { rows: LiveRow[]; current: string | null; now: number; onpick: (r: LiveRow) => void } =
		$props();
</script>

<div class="rows">
	{#each rows as r (r.key)}
		<ChannelRow row={r} {now} current={r.id === current} onclick={() => onpick(r)} />
	{/each}
</div>

<style>
	.rows {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(max(280px, 40%), 100%), 1fr));
		gap: 4px 28px;
		max-height: 46vh;
		margin-top: 16px;
		overflow-y: auto;
	}
	:global(.phone) .rows {
		gap: 0 16px;
		margin-top: 8px;
	}
	:global(.phone) .rows :global(.row) {
		--row-h: 56px;
	}
</style>
