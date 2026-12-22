<script lang="ts">
	import TopicPage from '#lib/settings/TopicPage.svelte';
	import { invalidateAll } from '$app/navigation';
	import { deleteIptvProvider, syncIptvProvider, updateIptvProvider } from '#lib/api/iptv.js';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import { toasts, Confirm, SettingRow } from '@koblibs/ui';
	import { followLivetv } from './live.js';
	import ProviderDialog from './ProviderDialog.svelte';
	import { providerError, providerMeta, type Provider } from './providers.js';

	let { providers }: { providers: Provider[] } = $props();
	followLivetv();

	let busy = $state<string | null>(null);
	let dialog = $state<{ provider?: Provider } | null>(null);
	let deleting = $state<Provider | null>(null);

	async function act(
		p: Provider,
		run: () => Promise<unknown>,
		ok: string,
		fail: string,
		reload = false
	) {
		busy = p.id;
		try {
			await run();
			if (reload) await invalidateAll();
			toasts.show(ok);
		} catch (e) {
			toasts.error(fail, e);
		} finally {
			busy = null;
		}
	}

	async function remove(p: Provider) {
		deleting = null;
		await act(
			p,
			() => deleteIptvProvider(p.id),
			`Deleted ${p.name}`,
			`Could not delete ${p.name}`,
			true
		);
	}
</script>

<TopicPage id="iptvSources">
	{#snippet actions()}
		<button class="btn btn-quiet btn-sm" onclick={() => (dialog = {})}>Add source</button>
	{/snippet}
	{#each providers as p (p.id)}
		<SettingRow label={p.name} help={joinMeta(...providerMeta(p))} error={providerError(p)}>
			<MoreMenu label="More for {p.name}" disabled={busy === p.id}>
				<button role="menuitem" onclick={() => (dialog = { provider: p })}>Edit</button>
				<button
					role="menuitem"
					onclick={() =>
						act(p, () => syncIptvProvider(p.id), `Syncing ${p.name}`, `Could not sync ${p.name}`)}
				>
					Sync now
				</button>
				<button
					role="menuitem"
					onclick={() =>
						act(
							p,
							() => updateIptvProvider(p.id, { enabled: !p.enabled }),
							p.enabled ? `Turned off ${p.name}` : `Turned on ${p.name}`,
							`Could not change ${p.name}`,
							true
						)}
				>
					{p.enabled ? 'Turn off' : 'Turn on'}
				</button>
				<hr />
				<button role="menuitem" class="danger" onclick={() => (deleting = p)}>Delete source</button>
			</MoreMenu>
		</SettingRow>
	{:else}
		<SettingRow
			label="No IPTV sources yet"
			help="Add one with the server address and login from your provider."
		/>
	{/each}
</TopicPage>

{#if dialog}
	<ProviderDialog provider={dialog.provider} onClose={() => (dialog = null)} />
{/if}

{#if deleting}
	{const p = $derived(deleting)}
	<Confirm
		title="Delete {p.name}?"
		message="Its streams are removed, along with channels that no other source carries."
		confirmLabel="Delete source"
		onCancel={() => (deleting = null)}
		onConfirm={() => remove(p)}
	/>
{/if}
