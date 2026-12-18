<script lang="ts">
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import AgentsSection from '#lib/settings/notifications/AgentsSection.svelte';
	import IdentitiesSection from '#lib/settings/notifications/IdentitiesSection.svelte';

	let { data } = $props();
</script>

<GroupPage id="notifications">
	<AgentsSection types={data.types} agents={data.agents} />
	<IdentitiesSection
		chat={data.chat}
		users={data.users}
		agents={data.agents}
		publicUrl={data.publicUrl}
	/>
</GroupPage>
