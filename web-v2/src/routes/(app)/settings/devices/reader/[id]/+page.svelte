<script lang="ts">
	import DevicePage from '#lib/settings/devices/DevicePage.svelte';
	import { topicHref } from '#lib/settings/places.js';

	let { data } = $props();
</script>

<DevicePage {...data} listHref={topicHref('devices', 'devices')} />
