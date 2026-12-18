<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import Plus from '@lucide/svelte/icons/plus';
	import { invalidateAll } from '$app/navigation';
	import type { UserSummary } from '#lib/api/types.js';
	import { deleteUser, updateUser } from '#lib/api/users.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toasts, Avatar, Confirm, SectionCard } from '@koblibs/ui';
	import RowMenu from '#lib/manage/MoreMenu.svelte';
	import PasswordDialog from './PasswordDialog.svelte';
	import UserDialog from './UserDialog.svelte';
	import { sortUsers, userMeta, userName } from './people.js';

	let { users }: { users: UserSummary[] } = $props();

	const meId = $derived(auth.me?.user_id);
	const sorted = $derived(sortUsers(users, meId));
	let editing = $state<UserSummary | 'new' | null>(null);
	let resetting = $state<UserSummary | null>(null);
	let deleting = $state<UserSummary | null>(null);

	async function setKids(u: UserSummary, v: boolean) {
		try {
			await updateUser(u.id, { is_kids: v });
			await invalidateAll();
			toasts.show(
				v ? `${userName(u)} now has a kids profile` : `${userName(u)} no longer has a kids profile`
			);
		} catch (e) {
			toasts.error('Could not change the kids profile', e);
		}
	}

	async function remove(u: UserSummary) {
		await deleteUser(u.id);
		deleting = null;
		await invalidateAll();
		toasts.show(`${userName(u)} deleted`);
	}
</script>

<SectionCard {...section('users')}>
	{#snippet actions()}
		<button class="btn btn-primary btn-sm" onclick={() => (editing = 'new')}>
			<Plus size={16} /> Add person
		</button>
	{/snippet}
	{#each sorted as u (u.id)}
		{@const isMe = u.id === meId}
		<div class="row">
			<Avatar name={userName(u)} src={u.avatar_url} size={36} />
			<div class="text">
				<span class="label">{userName(u)}</span>
				<span class="help">{userMeta(u, meId)}</span>
			</div>
			<RowMenu label="Actions for {userName(u)}">
				<button role="menuitem" onclick={() => (editing = u)}>Edit…</button>
				<button role="menuitem" onclick={() => (resetting = u)}>Reset password…</button>
				{#if !isMe}
					<button role="menuitem" onclick={() => setKids(u, !u.is_kids)}>
						{u.is_kids ? 'Turn off kids profile' : 'Make a kids profile'}
					</button>
					<hr />
					<button role="menuitem" class="danger" onclick={() => (deleting = u)}>Delete…</button>
				{/if}
			</RowMenu>
		</div>
	{/each}
</SectionCard>

{#if editing}
	<UserDialog
		user={editing === 'new' ? null : editing}
		isMe={editing !== 'new' && editing.id === meId}
		onClose={() => (editing = null)}
	/>
{/if}
{#if resetting}
	<PasswordDialog user={resetting} onClose={() => (resetting = null)} />
{/if}
{#if deleting}
	{@const u = deleting}
	<Confirm
		title="Delete {userName(u)}?"
		message="Their account, reading and watching progress, lists and devices are deleted. This cannot be undone."
		confirmLabel="Delete"
		onCancel={() => (deleting = null)}
		onConfirm={() => remove(u)}
	/>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 10px 0;
		border-top: 1px solid var(--line-soft);
	}
	.row:first-child {
		border-top: 0;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.label {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		margin-top: 2px;
		overflow-wrap: anywhere;
	}
</style>
