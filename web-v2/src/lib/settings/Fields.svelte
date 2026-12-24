<script lang="ts">
	import { isShown } from '@koblibs/ui';
	import ConfigField from './ConfigField.svelte';
	import { serverConfig } from './config.svelte.js';
	import { commonFields, configFields, sectionDef } from './fields.js';
	import { fieldInUse } from './inUse.js';

	let { id, compact = false }: { id: string; compact?: boolean } = $props();

	const fields = $derived(
		(compact ? commonFields(sectionDef(id)) : configFields(id)).filter(
			(f) => fieldInUse(f) && isShown(f, serverConfig.value as unknown as Record<string, unknown>)
		)
	);
</script>

{#each fields as f (f.key)}<ConfigField field={f} {compact} />{/each}
