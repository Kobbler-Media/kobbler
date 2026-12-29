<script lang="ts">
	import type { FactLink } from './facts.js';

	let { links }: { links: FactLink[] } = $props();
</script>

{#each links as l, i (l.href + i)}{i ? ', ' : ''}<a href={l.href}>{l.text}</a>{/each}

<style>
	a:hover {
		color: var(--action);
	}
</style>
