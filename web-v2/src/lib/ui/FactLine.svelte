<script lang="ts">
	import FactLinks from './FactLinks.svelte';
	import { factParts, type FactLine } from './facts.js';

	/** The facts under a title in a hero, with a dot between them. */
	let { facts }: { facts: FactLine } = $props();
</script>

{#each factParts(facts) as part, i (i)}{i
		? ' · '
		: ''}{#if typeof part === 'string'}{part}{:else}<FactLinks links={part} />{/if}{/each}
