<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, children }: { title: string; children: Snippet } = $props();
</script>

<details class="guide">
	<summary>{title}</summary>
	<div class="body">{@render children()}</div>
</details>

<style>
	.guide {
		border-top: 1px solid var(--line-soft);
	}
	summary {
		display: flex;
		align-items: center;
		min-height: 48px;
		font-weight: 600;
		cursor: pointer;
		color: var(--action);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding-bottom: 16px;
		color: var(--text-md);
		font-size: var(--fs-sm);
		line-height: 1.55;
		overflow-wrap: anywhere;
	}
	.body :global(ol) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-left: 20px;
	}
	.body :global(a) {
		color: var(--action);
	}
	.body :global(code) {
		font-family: ui-monospace, monospace;
		color: var(--text-hi);
	}
	.body :global(.notice) {
		padding: 10px 12px;
		border-radius: var(--r2);
		background: color-mix(in srgb, var(--acc-wanted) 14%, transparent);
		color: var(--text-hi);
	}
	.body :global(.value) {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.body :global(.step-head) {
		font-weight: 600;
		color: var(--text-hi);
		margin-top: 4px;
	}
</style>
