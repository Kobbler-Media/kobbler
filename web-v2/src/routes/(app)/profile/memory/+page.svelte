<script lang="ts">
	import Memory from '#lib/profile/memory/Memory.svelte';

	let { data } = $props();
</script>

<Memory memory={data.memory} />
