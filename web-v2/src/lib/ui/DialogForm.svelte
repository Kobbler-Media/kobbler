<script lang="ts">
	import type { Snippet } from 'svelte';

	let { id, onsubmit, children }: { id: string; onsubmit: () => void; children: Snippet } =
		$props();
</script>

<form
	{id}
	class="dform"
	onsubmit={(e) => {
		e.preventDefault();
		onsubmit();
	}}
>
	{@render children()}
</form>

<style>
	.dform {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.dform :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
	}
	.dform :global(.label) {
		font-weight: 600;
	}
	.dform :global(.check) {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
	}
	.dform :global(.check input) {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.dform :global(.small) {
		font-size: var(--fs-sm);
	}
	.dform :global(.small a) {
		color: var(--action);
	}
	.dform :global(.err) {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
