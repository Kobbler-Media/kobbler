<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, children }: { title: string; children: Snippet } = $props();
</script>

<section>
	<h3>{title}</h3>
	<div class="fields">{@render children()}</div>
</section>

<style>
	section + :global(section) {
		padding-top: 20px;
		border-top: 1px solid var(--line-soft);
	}
	section {
		padding-bottom: 20px;
	}
	section:last-child {
		padding-bottom: 4px;
	}
	h3 {
		margin-bottom: 12px;
		font-size: var(--fs-md);
		font-weight: 700;
	}
	.fields {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px 12px;
	}
	.fields > :global(*) {
		grid-column: 1 / -1;
	}
	/* The two ends of a range stand side by side. */
	.fields > :global(.half) {
		grid-column: auto;
	}
</style>
