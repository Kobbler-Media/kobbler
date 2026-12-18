<script lang="ts">
	import { testKobloadConnection } from '#lib/api/wanted.js';
	import { ActionRow } from '@koblibs/ui';
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import { kobloadTestLine } from '#lib/settings/downloads/kobload.js';
	import MigrationSection from '#lib/settings/downloads/MigrationSection.svelte';
	import PlexSection from '#lib/settings/downloads/PlexSection.svelte';

	let { data } = $props();
</script>

<GroupPage id="downloads">
	<ConfigSection id="kobload" config={data.config}>
		{#snippet after()}
			<ActionRow
				label="Test connection"
				help="Checks the saved address and API key."
				button="Test"
				disabled={!data.config.kobload_base_url}
				run={async () => kobloadTestLine(await testKobloadConnection())}
			/>
		{/snippet}
	</ConfigSection>
	<ConfigSection id="wanted" config={data.config} />
	<MigrationSection config={data.config} roots={data.roots} />
	<PlexSection status={data.plex} users={data.users} />
</GroupPage>
