<script lang="ts">
	import { SettingRow } from '@koblibs/ui';
	import type { ChatMemoryUser } from '#lib/api/types.js';
	import { ago } from '#lib/manage/time.js';
	import { usageLine } from '#lib/profile/memory/memory.js';
	import { serverConfig } from '../config.svelte.js';
	import Fields from '../Fields.svelte';
	import { personLabel } from '../notifications/identities.js';
	import TopicPage from '../TopicPage.svelte';

	let { people }: { people: ChatMemoryUser[] } = $props();
	const c = $derived(serverConfig.value);
</script>

<TopicPage id="assistant">
	{#if c.chat_enabled && c.koblem_service_url?.trim()}
		<SettingRow
			label="Running on local AI"
			help="The assistant uses Koblem, so the provider settings below are ignored. Clear the Koblem address to use a provider."
		/>
	{/if}
	<Fields id="assistant" />
	{#if people.length}
		<h2>Who uses it</h2>
		{#each people as p (p.user_id)}
			<SettingRow
				label={personLabel(p)}
				help="{usageLine(p)}{p.last_seen ? ` · last seen ${ago(p.last_seen)}` : ''}"
			/>
		{/each}
	{/if}
</TopicPage>

<style>
	h2 {
		margin-top: 20px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
</style>
