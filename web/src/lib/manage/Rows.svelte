<script lang="ts">
	import type { Snippet } from 'svelte';
	let { children, label }: { children: Snippet; label: string } = $props();
</script>

<ul class="rows" aria-label={label}>{@render children()}</ul>

<style>
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line-soft);
	}
</style>
