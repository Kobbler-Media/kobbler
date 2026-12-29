<script lang="ts">
	import { CEILINGS } from './identities.js';

	let { value = $bindable() }: { value: string } = $props();
	const help = $derived(CEILINGS.find((c) => c.value === value)?.help ?? '');
</script>

<label class="field">
	<span class="label">Limit in chat</span>
	<select class="select" bind:value>
		{#each CEILINGS as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
	</select>
	<span class="muted small">{help}. Their own role still applies, so a viewer stays a viewer.</span>
</label>
