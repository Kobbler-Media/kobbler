<script lang="ts">
	import { ActionRow } from '@koblibs/ui';
	import { testKobloadConnection } from '#lib/api/wanted.js';
	import { serverConfig } from '../config.svelte.js';
	import { kobloadTestLine } from '../downloads/kobload.js';
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';
</script>

<TopicPage id="kobload">
	<Fields id="kobload" />
	<ActionRow
		label="Test connection"
		help="Checks the saved address and API key."
		button="Test"
		disabled={!serverConfig.value.kobload_base_url}
		run={async () => kobloadTestLine(await testKobloadConnection())}
	/>
</TopicPage>
