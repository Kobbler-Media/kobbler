<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { copyText, toasts, ActionRow, advanced, SectionCard, SettingRow } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { disconnectPlexServer, syncPlex, type PlexStatus } from '#lib/api/plex.js';
	import type { UserSummary } from '#lib/api/types.js';
	import PlexConnect from './PlexConnect.svelte';
	import PlexPerson from './PlexPerson.svelte';

	let { status, users }: { status: PlexStatus; users: UserSummary[] } = $props();

	const webhook = $derived(status.server ? `${location.origin}${status.server.webhook_path}` : '');
	const now = new Date();

	const copy = () => copyText(webhook, 'Webhook address copied');
</script>

<SectionCard {...section('plex')}>
	{#if !status.server}
		<PlexConnect />
	{:else}
		<SettingRow
			label="Server"
			help={advanced.on
				? `${status.server.base_url}, machine ${status.server.machine_id}`
				: status.server.base_url}
		/>
		<ActionRow
			label="Sync now"
			help="Runs a full sync for everyone who is linked."
			button="Sync now"
			run={async () => {
				await syncPlex();
				return 'Sync started. Watch states update in the background.';
			}}
		/>
		<SettingRow
			label="Instant updates"
			help="Add this webhook in Plex under Settings, Webhooks."
			stack
		>
			<code class="hook">{webhook}</code>
			<button class="btn btn-quiet btn-sm" onclick={copy}>Copy</button>
		</SettingRow>

		<h3>People</h3>
		{#if status.plex_users_error}
			<p class="err" role="alert">Could not list Plex users: {status.plex_users_error}</p>
		{/if}
		{#each users as user (user.id)}
			<PlexPerson {user} {status} {now} />
		{/each}

		<hr />
		<ActionRow
			label="Disconnect Plex"
			help="Stops syncing and removes every link."
			button="Disconnect"
			danger
			confirm={{
				title: 'Disconnect Plex?',
				message: 'Every person is unlinked from Plex. Watch history already synced stays.',
				confirmLabel: 'Disconnect'
			}}
			run={async () => {
				await disconnectPlexServer();
				await invalidateAll();
				toasts.show('Plex disconnected');
			}}
		/>
	{/if}
</SectionCard>

<style>
	.hook {
		flex: 1;
		min-width: 0;
		padding: 10px 12px;
		border-radius: var(--r2);
		background: var(--elev2);
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	h3 {
		font-size: var(--fs-md);
		margin-top: 16px;
	}
	hr {
		border: 0;
		border-top: 1px solid var(--line-soft);
		margin: 8px 0 0;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin-top: 4px;
	}
</style>
