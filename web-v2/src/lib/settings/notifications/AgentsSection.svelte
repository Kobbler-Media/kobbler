<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { invalidateAll } from '$app/navigation';
	import {
		deleteNotificationAgent,
		testNotificationAgent,
		updateNotificationAgent,
		type NotificationAgent,
		type NotificationAgentType
	} from '#lib/api/notifications.js';
	import { SectionCard, SettingRow, Switch, toasts, Confirm, errorText } from '@koblibs/ui';
	import { triggerSummary } from './agents.js';
	import AgentDialog from './AgentDialog.svelte';
	import RowMenu from '#lib/manage/MoreMenu.svelte';

	let { types, agents }: { types: NotificationAgentType[]; agents: NotificationAgent[] } = $props();

	let adding = $state(false);
	let editing = $state<NotificationAgent | undefined>();
	let deleting = $state<NotificationAgent | undefined>();
	let busy = $state<Record<string, boolean>>({});
	let results = $state<Record<string, { ok: boolean; text: string }>>({});

	async function setEnabled(a: NotificationAgent, enabled: boolean) {
		busy = { ...busy, [a.id]: true };
		try {
			await updateNotificationAgent(a.id, { enabled });
			await invalidateAll();
			toasts.show(enabled ? `${a.name} turned on` : `${a.name} turned off`);
		} catch (e) {
			toasts.error(`Could not turn ${enabled ? 'on' : 'off'} ${a.name}`, e);
		} finally {
			busy = { ...busy, [a.id]: false };
		}
	}

	async function test(a: NotificationAgent) {
		busy = { ...busy, [a.id]: true };
		try {
			await testNotificationAgent(a.id);
			// The API only queues the send; delivery happens in a background job.
			results = {
				...results,
				[a.id]: {
					ok: true,
					text: `Test message queued for ${a.name}. It should arrive within a minute; if not, the failed send shows in Activity.`
				}
			};
		} catch (e) {
			results = {
				...results,
				[a.id]: { ok: false, text: errorText(e, 'The test could not be sent.') }
			};
			toasts.error(`Could not test ${a.name}`, e);
		} finally {
			busy = { ...busy, [a.id]: false };
		}
	}

	async function remove(a: NotificationAgent) {
		try {
			await deleteNotificationAgent(a.id);
		} catch (e) {
			toasts.error(`Could not delete ${a.name}`, e);
			throw e;
		}
		deleting = undefined;
		await invalidateAll();
		toasts.show(`${a.name} deleted`);
	}
</script>

<SectionCard {...section('agents')}>
	{#snippet actions()}
		<button class="btn btn-quiet btn-sm" onclick={() => (adding = true)}>Add service</button>
	{/snippet}
	{#each agents as a (a.id)}
		<SettingRow label={a.name} help="{a.display_name} · {triggerSummary(a)}">
			<Switch
				checked={a.enabled}
				label="{a.name} on"
				disabled={busy[a.id]}
				onchange={(v) => setEnabled(a, v)}
			/>
			<RowMenu label="More for {a.name}">
				<button role="menuitem" onclick={() => (editing = a)}>Edit…</button>
				<button role="menuitem" disabled={busy[a.id]} onclick={() => test(a)}>Send a test</button>
				<hr />
				<button role="menuitem" class="danger" onclick={() => (deleting = a)}>Delete…</button>
			</RowMenu>
		</SettingRow>
		{#if results[a.id]}<p class="result" class:bad={!results[a.id].ok} role="status">
				{results[a.id].text}
			</p>{/if}
	{:else}
		<p class="muted empty-row">
			No services yet. Add Pushover, Discord, Google Chat or Plex to hear about new downloads.
		</p>
	{/each}
</SectionCard>

{#if adding}<AgentDialog {types} onClose={() => (adding = false)} />{/if}
{#if editing}<AgentDialog {types} agent={editing} onClose={() => (editing = undefined)} />{/if}
{#if deleting}
	{@const d = deleting}
	<Confirm
		title="Delete {d.name}?"
		message="Kobbler stops sending to it straight away. Its settings, including any keys, are removed."
		onCancel={() => (deleting = undefined)}
		onConfirm={() => remove(d)}
	/>
{/if}

<style>
	.result {
		margin: -4px 0 8px;
		color: var(--ok);
		font-size: var(--fs-sm);
	}
	.result.bad {
		color: var(--err);
	}
	.empty-row {
		padding: 12px 0;
	}
</style>
