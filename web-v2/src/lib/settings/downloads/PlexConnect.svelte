<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { connectPlexServer } from '#lib/api/plex.js';
	import { toasts, SettingRow } from '@koblibs/ui';
	import SecretInput from './SecretInput.svelte';

	let url = $state('');
	let token = $state('');
	let busy = $state(false);
	let error = $state('');

	async function connect() {
		busy = true;
		error = '';
		try {
			await connectPlexServer(url.trim(), token.trim());
			token = '';
			await invalidateAll();
			toasts.show('Plex server connected');
		} catch (e) {
			if (e instanceof ApiError && e.status < 500) error = e.message;
			else toasts.error('Could not connect Plex', e);
		} finally {
			busy = false;
		}
	}
</script>

<SettingRow label="Server address" help="Your Plex Media Server, with its port." forId="plex-url">
	<input
		id="plex-url"
		class="input"
		type="url"
		autocomplete="off"
		spellcheck="false"
		placeholder="http://192.168.1.10:32400"
		bind:value={url}
		disabled={busy}
	/>
</SettingRow>
<SettingRow
	label="Owner's Plex token"
	help="The X-Plex-Token of the account that owns the server."
	forId="plex-token"
>
	<SecretInput id="plex-token" bind:value={token} disabled={busy} />
</SettingRow>
<SettingRow label="Connect" help="Checks the server answers and accepts the token." {error}>
	<button
		class="btn btn-primary btn-sm"
		disabled={busy || !url.trim() || !token.trim()}
		onclick={connect}
	>
		{busy ? 'Connecting…' : 'Connect'}
	</button>
</SettingRow>

<style>
	.input {
		width: min(340px, 100%);
	}
	@media (max-width: 600px) {
		.input {
			width: 100%;
		}
	}
</style>
