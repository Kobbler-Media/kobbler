<script lang="ts">
	import type { NotificationAgent } from '#lib/api/notifications.js';
	import { copyText } from '@koblibs/ui';
	import Guide from './Guide.svelte';
	import { agentOfType, configText } from './setup.js';

	let { agents }: { agents: NotificationAgent[] } = $props();
	const agent = $derived(agentOfType(agents, 'discord'));
	const channel = $derived(configText(agent, 'channel_id'));
	const systemChannel = $derived(configText(agent, 'system_channel_id'));
</script>

<Guide title="Set up the Discord bot">
	{#if agent}
		<p>
			The bot token lives in the “{agent.name}” notification service above. Kobbler opens the
			connection to Discord itself, so nothing needs to be reachable from outside your network, and
			a new token takes effect within a minute.
		</p>
	{:else}
		<p class="notice">
			No Discord bot yet. Add a Discord notification service above first: it holds the bot token and
			the channel for announcements.
		</p>
	{/if}
	{#if channel}
		<p class="value">
			Announcements go to channel <code>{channel}</code>
			<button class="btn btn-quiet btn-sm" onclick={() => copyText(channel, 'Channel ID copied')}>
				Copy
			</button>
		</p>
		<p class="muted">
			New downloads and imports are posted there{systemChannel
				? ''
				: ', along with failures and server alerts'}. Questions asked in a DM are answered in that
			DM.
		</p>
	{/if}
	{#if systemChannel}
		<p class="value">
			System notices go to channel <code>{systemChannel}</code>
			<button
				class="btn btn-quiet btn-sm"
				onclick={() => copyText(systemChannel, 'Channel ID copied')}
			>
				Copy
			</button>
		</p>
	{/if}
	<p class="step-head">In the Discord developer portal</p>
	<ol>
		<li>
			Open <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">
				Applications
			</a>, create one, then under <strong>Bot</strong> press <strong>Reset Token</strong> and paste it
			into the Discord service.
		</li>
		<li>
			Invite the bot to your server before the next step (see the last step). Once it has joined it
			stays joined.
		</li>
		<li>
			Set <strong>Installation, Install Link</strong> to <strong>None</strong>, then turn
			<strong>Public Bot</strong> off on the Bot tab. In that order: with an install link still set Discord
			refuses with “Cannot have install fields on a private application.” at the top of the page.
		</li>
		<li>
			Leave <strong>Requires OAuth2 Code Grant</strong> off. With it on the invite link fails with an
			error that does not mention it.
		</li>
		<li>
			Leave <strong>Interactions Endpoint URL</strong> blank, or buttons in chat stop working.
		</li>
		<li>
			Leave all three <strong>Privileged Gateway Intents</strong> off. The bot only answers DMs and messages
			that mention it, and Discord always delivers those.
		</li>
		<li>
			Under <strong>OAuth2, URL Generator</strong>, tick <code>bot</code> (not
			<code>applications.commands</code>), then View Channels, Send Messages, Read Message History
			and Embed Links (permissions <code>84992</code>). Open the link and add the bot to a server
			you share with everyone who will use it.
		</li>
	</ol>
	<p class="muted">
		Discord only lets people DM a bot they share a server with, so a small private server is enough.
		Each person's Discord account is linked to a kobbler person the first time they message it.
	</p>
	<p class="muted">
		To check it connected, look at the server's member list: the bot shows as online while kobbler
		holds the connection.
	</p>
</Guide>
