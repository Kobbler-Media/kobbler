<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { groupNote, groupProgress, type JobGroup } from '#lib/manage/jobs.js';

	let { g, busy, oncancel }: { g: JobGroup; busy: boolean; oncancel: () => void } = $props();

	const running = $derived(g.jobs.some((j) => j.status === 'running'));
	const progress = $derived(groupProgress(g));
</script>

<li>
	<div class="text">
		<span class="t">{g.label}</span>
		<span class="m">{groupNote(g)}</span>
		{#if running && progress !== null}
			<span
				class="bar"
				role="progressbar"
				aria-label="Progress of {g.label}"
				aria-valuenow={progress}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				<span style:width="{progress}%"></span>
			</span>
		{/if}
	</div>
	{#if running && progress !== null}<span class="pct">{progress}%</span>{/if}
	<button
		class="icon-btn"
		disabled={busy}
		aria-label="Cancel {g.label}"
		title="Cancel"
		onclick={oncancel}
	>
		<X size={16} />
	</button>
</li>

<style>
	li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 56px;
		padding: 6px 6px 6px 12px;
		border-radius: var(--r2);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.t {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.m,
	.pct {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.pct {
		font-variant-numeric: tabular-nums;
	}
	.bar {
		height: 4px;
		margin-top: 4px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-down);
		transition: width 0.3s var(--ease);
	}
	.icon-btn {
		color: var(--text-lo);
	}
</style>
