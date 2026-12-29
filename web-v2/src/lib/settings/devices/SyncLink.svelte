<script lang="ts">
	import type { DeviceType } from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { topicHref } from '#lib/settings/places.js';
	import CopyField from './CopyField.svelte';
	import { syncLinkProblem } from './devices.js';

	let { url, type }: { url: string; type: DeviceType } = $props();
	const problem = $derived(syncLinkProblem(url, auth.isAdmin));
</script>

<div class="sync">
	<CopyField label="Sync link" value={url} id="sync-link" />
	{#if problem}
		<p class="warn" role="alert">
			{problem}
			{#if auth.isAdmin}
				<a href={topicHref('devices', 'kobo', 'public_proxy_url')}>Open Kobo sync</a>
			{/if}
		</p>
	{/if}
	{#if type === 'kobo'}
		<ol class="steps">
			<li>Connect the Kobo to a computer with a USB cable.</li>
			<li>Open the file .kobo/Kobo/Kobo eReader.conf on it.</li>
			<li>Under [OneStoreServices], set api_endpoint to the sync link above.</li>
			<li>Save the file, eject the Kobo and sync it.</li>
		</ol>
	{:else}
		<p class="muted">Paste the sync link into the reader app that syncs with kobbler.</p>
	{/if}
	<p class="muted small">
		Anyone with this link can sync as this device. You can make a new one at any time.
	</p>
</div>

<style>
	.sync {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.warn {
		color: var(--warn);
		font-size: var(--fs-sm);
	}
	.warn a {
		text-decoration: underline;
	}
	.steps {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
