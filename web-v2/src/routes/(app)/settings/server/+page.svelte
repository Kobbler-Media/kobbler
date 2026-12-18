<script lang="ts">
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import BackupSection from '#lib/settings/system/BackupSection.svelte';
	import JobsSection from '#lib/settings/system/JobsSection.svelte';

	let { data } = $props();
</script>

<GroupPage id="server">
	<ConfigSection id="server" config={data.config} />
	<BackupSection />
	<JobsSection data={data.jobs} />
	<ConfigSection id="lists" config={data.config} />
	<ConfigSection id="storage" config={data.config} />
</GroupPage>
