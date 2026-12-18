<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { invalidateAll } from '$app/navigation';
	import { deleteChatIdentity, rejectChatPairing, updateChatIdentity } from '#lib/api/chat.js';
	import type { NotificationAgent } from '#lib/api/notifications.js';
	import type {
		ChatIdentitiesResponse,
		ChatIdentity,
		ChatPendingPairing,
		UserSummary
	} from '#lib/api/types.js';
	import { ago } from '#lib/manage/time.js';
	import { advanced, SectionCard, SettingRow, toasts, Confirm, StatusPill } from '@koblibs/ui';
	import ApproveDialog from './ApproveDialog.svelte';
	import DiscordSetup from './DiscordSetup.svelte';
	import GoogleChatSetup from './GoogleChatSetup.svelte';
	import {
		ceilingLabel,
		identityLabel,
		identityStatus,
		pairingTimeLeft,
		personLabel,
		transportName
	} from './identities.js';
	import IdentityDialog from './IdentityDialog.svelte';
	import RowMenu from '#lib/manage/MoreMenu.svelte';

	let {
		chat,
		users,
		agents,
		publicUrl
	}: {
		chat: ChatIdentitiesResponse;
		users: UserSummary[];
		agents: NotificationAgent[];
		publicUrl: string | null | undefined;
	} = $props();

	let adding = $state(false);
	let editing = $state<ChatIdentity | undefined>();
	let removing = $state<ChatIdentity | undefined>();
	let approving = $state<ChatPendingPairing | undefined>();
	let busy = $state<Record<string, boolean>>({});

	const has = (id: string) => chat.transports.some((t) => t.id === id);
	const service = (id: string) => transportName(id, chat.transports);

	function sub(i: ChatIdentity): string {
		const parts = [
			service(i.transport),
			`${personLabel({ display_name: i.user_display_name, email: i.user_email })}`,
			`limit ${ceilingLabel(i.max_role).toLowerCase()}`
		];
		if (i.last_seen_at) parts.push(`last message ${ago(i.last_seen_at)}`);
		return parts.join(' · ');
	}

	async function setEnabled(i: ChatIdentity, enabled: boolean) {
		busy = { ...busy, [i.id]: true };
		try {
			await updateChatIdentity(i.id, { enabled });
			await invalidateAll();
			toasts.show(enabled ? 'Chat account turned on' : 'Chat account turned off');
		} catch (e) {
			toasts.error('Could not change the chat account', e);
		} finally {
			busy = { ...busy, [i.id]: false };
		}
	}

	async function dismiss(p: ChatPendingPairing) {
		busy = { ...busy, [p.id]: true };
		try {
			await rejectChatPairing(p.id);
			await invalidateAll();
			toasts.show('Request dismissed');
		} catch (e) {
			toasts.error('Could not dismiss the request', e);
		} finally {
			busy = { ...busy, [p.id]: false };
		}
	}

	async function remove(i: ChatIdentity) {
		try {
			await deleteChatIdentity(i.id);
		} catch (e) {
			toasts.error('Could not remove the chat account', e);
			throw e;
		}
		removing = undefined;
		await invalidateAll();
		toasts.show('Chat account removed');
	}
</script>

<SectionCard {...section('identities')}>
	{#snippet actions()}
		<button
			class="btn btn-quiet btn-sm"
			disabled={!chat.transports.length}
			onclick={() => (adding = true)}
		>
			Add chat account
		</button>
	{/snippet}

	{#if chat.pending_pairings.length}
		<h3 class="sub">Waiting for approval</h3>
		{#each chat.pending_pairings as p (p.id)}
			{@const left = pairingTimeLeft(p)}
			<SettingRow
				label="{p.display_name || p.external_id} sent code {p.code}"
				help={[
					service(p.transport),
					left ?? 'expired',
					advanced.on ? p.external_id : '',
					p.space ?? ''
				]
					.filter(Boolean)
					.join(' · ')}
			>
				<button class="btn btn-primary btn-sm" disabled={!left} onclick={() => (approving = p)}>
					Approve
				</button>
				<button class="btn btn-quiet btn-sm" disabled={busy[p.id]} onclick={() => dismiss(p)}>
					Dismiss
				</button>
			</SettingRow>
		{/each}
		<h3 class="sub">Linked accounts</h3>
	{/if}

	{#each chat.identities as i (i.id)}
		{@const st = identityStatus(i)}
		<SettingRow label={identityLabel(i)} help={sub(i)}>
			<StatusPill label={st.label} tone={st.tone} />
			<RowMenu label="More for {identityLabel(i)}">
				<button role="menuitem" onclick={() => (editing = i)}>Edit…</button>
				<button role="menuitem" disabled={busy[i.id]} onclick={() => setEnabled(i, !i.enabled)}>
					{i.enabled ? 'Turn off' : 'Turn on'}
				</button>
				<hr />
				<button role="menuitem" class="danger" onclick={() => (removing = i)}>Remove…</button>
			</RowMenu>
		</SettingRow>
		{#if advanced.on && !i.external_id}
			<p class="note muted">
				No stable account id learned yet; this link relies on the address staying the same.
			</p>
		{/if}
	{:else}
		<p class="muted empty-row">
			{chat.transports.length
				? 'Nobody is set up for chat yet. Add their chat address, or have them message the bot and approve the code.'
				: 'No chat service is available on this server.'}
		</p>
	{/each}

	{#if has('discord')}<DiscordSetup {agents} />{/if}
	{#if has('google_chat')}<GoogleChatSetup {agents} {publicUrl} />{/if}
</SectionCard>

{#if adding}<IdentityDialog
		transports={chat.transports}
		{users}
		onClose={() => (adding = false)}
	/>{/if}
{#if editing}<IdentityDialog
		transports={chat.transports}
		{users}
		identity={editing}
		onClose={() => (editing = undefined)}
	/>{/if}
{#if approving}<ApproveDialog
		pairing={approving}
		{users}
		service={service(approving.transport)}
		onClose={() => (approving = undefined)}
	/>{/if}
{#if removing}
	{@const r = removing}
	<Confirm
		title="Remove {identityLabel(r)}?"
		message="They will no longer be able to talk to the assistant from {service(
			r.transport
		)}. Their kobbler account is not affected."
		confirmLabel="Remove"
		onCancel={() => (removing = undefined)}
		onConfirm={() => remove(r)}
	/>
{/if}

<style>
	.sub {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		font-weight: 600;
		margin-top: 8px;
	}
	.note {
		margin: -6px 0 8px;
		font-size: var(--fs-sm);
	}
	.empty-row {
		padding: 12px 0;
	}
</style>
