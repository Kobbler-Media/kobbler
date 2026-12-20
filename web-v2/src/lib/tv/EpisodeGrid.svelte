<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Episode rows: one column, two where a single one would be mostly empty. */
	let { children }: { children: Snippet } = $props();
</script>

<div class="wrap">
	<ul>{@render children()}</ul>
</div>

<style>
	.wrap {
		container-type: inline-size;
	}
	ul {
		list-style: none;
		margin: 0 -8px;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 4px 24px;
	}
	@container (min-width: 1500px) {
		ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 699px) {
		ul {
			margin: 0;
		}
	}
</style>
