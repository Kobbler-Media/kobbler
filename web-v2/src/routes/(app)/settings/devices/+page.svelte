<script lang="ts">
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import DevicesSection from '#lib/settings/devices/DevicesSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';

	let { data } = $props();
</script>

<GroupPage id="devices">
	<DevicesSection devices={data.devices} users={data.users} counts={data.counts} />
	<ConfigSection id="kobo" config={data.config} />
	<ConfigSection id="koboLogging" config={data.config} />
</GroupPage>
