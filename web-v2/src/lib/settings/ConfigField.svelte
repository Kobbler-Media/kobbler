<script lang="ts">
	import { serverConfig } from './config.svelte.js';
	import type { FieldDef } from './fields.js';
	import SettingField from './SettingField.svelte';

	let { field, compact = false }: { field: FieldDef; compact?: boolean } = $props();
</script>

<SettingField
	{field}
	raw={serverConfig.value[field.key]}
	save={(patch) => serverConfig.save(patch)}
	{compact}
/>
