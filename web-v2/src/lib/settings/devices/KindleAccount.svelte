<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import {
		completeKindleOAuth,
		disconnectKindle,
		getKindleAccount,
		getKindleOAuthUrl,
		refreshKindleDevices,
		updateKindleTarget,
		type KindleAccount,
		type KindleTarget
	} from '#lib/api/kindle.js';
	import { toasts, Confirm, advanced, SettingRow, Switch, errorText } from '@koblibs/ui';

	let { deviceId, initial = null }: { deviceId: string; initial?: KindleAccount | null } = $props();

	// svelte-ignore state_referenced_locally
	let account = $state<KindleAccount | null>(initial);
	let loadError = $state('');
	let busy = $state(false);
	let signInUrl = $state('');
	let pasted = $state('');
	let pasteError = $state('');
	let confirmDisconnect = $state(false);

	onMount(() => {
		if (!account) void load();
	});

	async function load() {
		loadError = '';
		try {
			account = await getKindleAccount();
		} catch (e) {
			loadError = errorText(e, 'Could not load the Amazon account.');
		}
	}

	async function startConnect() {
		busy = true;
		try {
			signInUrl = (await getKindleOAuthUrl()).url;
		} catch (e) {
			toasts.error('Could not start Amazon sign-in', e);
		} finally {
			busy = false;
		}
	}

	async function finishConnect() {
		busy = true;
		pasteError = '';
		try {
			await completeKindleOAuth(pasted.trim(), deviceId);
			signInUrl = '';
			pasted = '';
			await load();
			await invalidateAll();
			toasts.show('Amazon account connected');
		} catch (e) {
			pasteError = errorText(
				e,
				'That address did not work. Sign in again and paste the new address.'
			);
		} finally {
			busy = false;
		}
	}

	async function refresh() {
		busy = true;
		try {
			const { targets } = await refreshKindleDevices(deviceId);
			if (account) account = { ...account, targets };
			await invalidateAll();
			toasts.show(targets.length === 1 ? 'Found 1 Kindle' : `Found ${targets.length} Kindles`);
		} catch (e) {
			toasts.error('Could not look for Kindles', e);
		} finally {
			busy = false;
		}
	}

	async function disconnect() {
		await disconnectKindle();
		confirmDisconnect = false;
		account = { connected: false, account_id: null, targets: [] };
		await invalidateAll();
		toasts.show('Amazon account disconnected');
	}

	async function toggle(t: KindleTarget, enabled: boolean) {
		try {
			await updateKindleTarget(t.id, enabled);
			if (account)
				account = {
					...account,
					targets: account.targets.map((x) => (x.id === t.id ? { ...x, enabled } : x))
				};
			toasts.show(
				enabled
					? `Books will go to ${t.device_name || t.device_serial}`
					: `Books will not go to ${t.device_name || t.device_serial}`
			);
		} catch (e) {
			toasts.error('Could not change that Kindle', e);
		}
	}
</script>

{#if loadError}
	<SettingRow label="Amazon account" help={loadError}>
		<button class="btn btn-quiet btn-sm" onclick={load}>Try again</button>
	</SettingRow>
{:else if !account}
	<SettingRow label="Amazon account" help="Loading…" />
{:else if !account.connected}
	{#if !signInUrl}
		<SettingRow label="Amazon account" help="Not connected. Connect it to send books to Kindles.">
			<button class="btn btn-primary btn-sm" disabled={busy} onclick={startConnect}>
				{busy ? 'Opening…' : 'Connect'}
			</button>
		</SettingRow>
	{:else}
		<div class="connect">
			<p>
				1. <a href={signInUrl} target="_blank" rel="noopener noreferrer">Sign in to Amazon</a> in a new
				tab.
			</p>
			<p>
				2. When Amazon shows a blank or error page, copy the whole address from the address bar and
				paste it here.
			</p>
			<label class="sr-only" for="kindle-paste-{deviceId}">Address after signing in</label>
			<input
				id="kindle-paste-{deviceId}"
				class="input"
				placeholder="Paste the address here"
				bind:value={pasted}
				disabled={busy}
			/>
			{#if pasteError}<p class="err" role="alert">{pasteError}</p>{/if}
			<div class="buttons">
				<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => (signInUrl = '')}>
					Cancel
				</button>
				<button
					class="btn btn-primary btn-sm"
					disabled={busy || !pasted.trim()}
					onclick={finishConnect}
				>
					{busy ? 'Connecting…' : 'Connect'}
				</button>
			</div>
		</div>
	{/if}
{:else}
	<SettingRow
		label="Amazon account"
		help={advanced.on && account.account_id ? `Connected (${account.account_id})` : 'Connected'}
	>
		<button class="btn btn-quiet btn-sm" disabled={busy} onclick={refresh}>
			{busy ? 'Looking…' : 'Find Kindles'}
		</button>
	</SettingRow>
	{#if account.targets.length === 0}
		<p class="muted small">
			No Kindles found yet. Use Find Kindles after registering one to this Amazon account.
		</p>
	{/if}
	{#each account.targets as t (t.id)}
		<SettingRow
			label={t.device_name || t.device_serial}
			help={advanced.on ? t.device_serial : t.enabled ? 'Gets books picked for this device' : 'Off'}
		>
			<Switch
				checked={t.enabled}
				label="Send books to {t.device_name || t.device_serial}"
				onchange={(v) => toggle(t, v)}
			/>
		</SettingRow>
	{/each}
	<SettingRow label="Disconnect Amazon account" help="Stops sending books to every Kindle.">
		<button
			class="btn btn-quiet btn-sm danger-text"
			disabled={busy}
			onclick={() => (confirmDisconnect = true)}
		>
			Disconnect
		</button>
	</SettingRow>
{/if}

{#if confirmDisconnect}
	<Confirm
		title="Disconnect Amazon account?"
		message="Every Kindle in kobbler stops getting books, and the record of what was sent is removed. You can connect again later."
		confirmLabel="Disconnect"
		onCancel={() => (confirmDisconnect = false)}
		onConfirm={disconnect}
	/>
{/if}

<style>
	.connect {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 0;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.connect a {
		color: var(--action);
		text-decoration: underline;
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	.err {
		color: var(--err);
	}
	.small {
		font-size: var(--fs-sm);
		padding: 8px 0;
	}
	.danger-text {
		color: var(--err);
	}
</style>
