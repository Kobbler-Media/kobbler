<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { invalidateAll } from '$app/navigation';
	import {
		deleteStremioKey,
		syncStremioAccount,
		unlinkStremioAccount,
		type StremioAccount,
		type StremioApiKey
	} from '#lib/api/discover.js';
	import { toasts, Confirm, SectionCard, SettingRow, copyText } from '@koblibs/ui';
	import LinkAccountDialog from './LinkAccountDialog.svelte';
	import NewKeyDialog from './NewKeyDialog.svelte';
	import { accountSummary, addonUrl, keyMeta } from './stremio.js';

	let { account, keys }: { account: StremioAccount | null; keys: StremioApiKey[] } = $props();

	let linking = $state(false);
	let creating = $state(false);
	let syncing = $state(false);
	let unlinking = $state(false);
	let deleting = $state<StremioApiKey | null>(null);

	async function sync() {
		syncing = true;
		try {
			await syncStremioAccount();
			toasts.show('Stremio sync started');
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not start the Stremio sync', e);
		} finally {
			syncing = false;
		}
	}

	async function unlink() {
		await unlinkStremioAccount();
		unlinking = false;
		await invalidateAll();
		toasts.show('Stremio account unlinked');
	}

	async function removeKey(k: StremioApiKey) {
		await deleteStremioKey(k.id);
		deleting = null;
		await invalidateAll();
		toasts.show(`Key ${k.name} deleted`);
	}
</script>

<SectionCard {...section('stremio')}>
	{#if account}
		<SettingRow
			label="Linked account"
			help="{account.email}. {accountSummary(account)}."
			error={account.last_error ?? ''}
		>
			<button class="btn btn-quiet btn-sm" disabled={syncing} onclick={sync}>
				{syncing ? 'Starting…' : 'Sync now'}
			</button>
			<button class="btn btn-quiet btn-sm danger" onclick={() => (unlinking = true)}>Unlink</button>
		</SettingRow>
	{:else}
		<SettingRow
			label="Continue Watching from Stremio"
			help="Shows a Stremio account's Continue Watching on every profile's home. Kids see only what their rating allows."
		>
			<button class="btn btn-quiet btn-sm" onclick={() => (linking = true)}>Link account</button>
		</SettingRow>
	{/if}

	<SettingRow
		label="Addon keys"
		help={keys.length
			? 'Each key is its own addon address. Keys belong to your account.'
			: 'No keys yet. Create one to add kobbler to Stremio.'}
	>
		<button class="btn btn-quiet btn-sm" onclick={() => (creating = true)}>New key</button>
	</SettingRow>
	{#each keys as k (k.id)}
		<div class="key">
			<SettingRow label={k.name} help={keyMeta(k.created_at)}>
				<button
					class="btn btn-quiet btn-sm"
					onclick={() => copyText(addonUrl(location.origin, k.api_key), 'Addon address copied')}
				>
					Copy address
				</button>
				<button class="btn btn-quiet btn-sm danger" onclick={() => (deleting = k)}>Delete</button>
			</SettingRow>
		</div>
	{/each}
</SectionCard>

{#if linking}<LinkAccountDialog onClose={() => (linking = false)} />{/if}
{#if creating}<NewKeyDialog onClose={() => (creating = false)} />{/if}
{#if unlinking && account}
	<Confirm
		title="Unlink Stremio account?"
		message="Continue Watching from {account.email} disappears from every home page. You can link it again later."
		confirmLabel="Unlink"
		onCancel={() => (unlinking = false)}
		onConfirm={unlink}
	/>
{/if}
{#if deleting}
	{@const k = deleting}
	<Confirm
		title="Delete key {k.name}?"
		message="Stremio apps using this key stop working with kobbler. This cannot be undone."
		onCancel={() => (deleting = null)}
		onConfirm={() => removeKey(k)}
	/>
{/if}

<style>
	.key {
		padding-left: 16px;
	}
	.danger {
		color: var(--err);
	}
</style>
