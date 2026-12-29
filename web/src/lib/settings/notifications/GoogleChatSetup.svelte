<script lang="ts">
	import type { NotificationAgent } from '#lib/api/notifications.js';
	import { copyText } from '@koblibs/ui';
	import { topicHref } from '#lib/settings/places.js';
	import Guide from './Guide.svelte';
	import { agentOfType, configText, googleWebhookUrl } from './setup.js';

	let { agents, publicUrl }: { agents: NotificationAgent[]; publicUrl: string | null | undefined } =
		$props();
	const agent = $derived(agentOfType(agents, 'google_chat'));
	const project = $derived(configText(agent, 'project_number'));
	const webhook = $derived(googleWebhookUrl(publicUrl));
</script>

<Guide title="Set up the Google Chat app">
	<p class="step-head">App URL</p>
	{#if webhook}
		<p class="value">
			<code>{webhook}</code>
			<button class="btn btn-quiet btn-sm" onclick={() => copyText(webhook, 'App URL copied')}>
				Copy
			</button>
		</p>
		<p>
			Goes in <strong>Connection settings, App URL</strong>. Google only posts to a public HTTPS
			address with a valid certificate, so this must be reachable from outside your network.
		</p>
	{:else}
		<p class="notice">
			No server address is set, so there is no URL to give Google yet. Set it under <a
				href={topicHref('server', 'server', 'public_url')}
			>
				Server, Server address
			</a> and come back.
		</p>
	{/if}
	<p class="step-head">Audience (project number)</p>
	{#if !agent}
		<p class="notice">
			No Google Chat app yet. Add a Google Chat notification service above first: it holds the
			service account key and the project number.
		</p>
	{:else if project}
		<p class="value"><code>{project}</code> <span class="muted">from “{agent.name}”</span></p>
		<p>
			Google signs every message with this number, and a wrong one turns all of them away. It is the
			project number from the Cloud dashboard, not the project ID.
		</p>
	{:else}
		<p class="notice">
			Project number not set, so kobbler cannot check Google's signature and turns every message
			away. Copy the number from the
			<a href="https://console.cloud.google.com/home/dashboard" target="_blank" rel="noreferrer">
				Cloud project dashboard
			</a>
			into the Project number field of “{agent.name}” above.
		</p>
	{/if}
	<p class="step-head">In the Google Cloud console</p>
	<ol>
		<li>
			Open <a
				href="https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat"
				target="_blank"
				rel="noreferrer"
			>
				Google Chat API, Configuration
			</a> and fill in the app name, avatar URL and description. Until that page is saved every call fails
			with PERMISSION_DENIED.
		</li>
		<li>Under <strong>Connection settings</strong>, pick App URL and paste the URL above.</li>
		<li>
			Under <strong>Triggers</strong>, turn on <strong>Message</strong> and
			<strong>Added to space</strong>.
		</li>
		<li>
			Under <strong>Visibility</strong>, add the people or domain who may add the app, then save and
			add it to a space.
		</li>
	</ol>
	<p class="muted">Changes take a couple of minutes to reach Chat.</p>
</Guide>
