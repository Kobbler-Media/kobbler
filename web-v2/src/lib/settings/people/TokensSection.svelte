<script lang="ts">
	import TopicPage from '#lib/settings/TopicPage.svelte';
	import { copyText, toasts, Confirm } from '@koblibs/ui';
	import Plus from '@lucide/svelte/icons/plus';
	import { invalidateAll } from '$app/navigation';
	import { deleteIngestToken, renameIngestToken, revokeIngestToken } from '#lib/api/ops.js';
	import type { IngestTokenSummary } from '#lib/api/types.js';
	import NameDialog from '#lib/settings/devices/NameDialog.svelte';
	import RowMenu from '#lib/manage/MoreMenu.svelte';
	import TokenDialog from './TokenDialog.svelte';
	import { sortTokens, tokenMeta, tokenTitle, uploadAddress } from './people.js';

	let { tokens }: { tokens: IngestTokenSummary[] } = $props();

	const sorted = $derived(sortTokens(tokens));
	let creating = $state(false);
	let renaming = $state<IngestTokenSummary | null>(null);
	let revoking = $state<IngestTokenSummary | null>(null);
	let deleting = $state<IngestTokenSummary | null>(null);

	const copy = (text: string, what: string) => copyText(text, `${what} copied`);

	async function rename(t: IngestTokenSummary, name: string) {
		await renameIngestToken(t.id, name);
		renaming = null;
		await invalidateAll();
		toasts.show('Token renamed');
	}

	async function revoke(t: IngestTokenSummary) {
		await revokeIngestToken(t.id);
		revoking = null;
		await invalidateAll();
		toasts.show(`${tokenTitle(t)} revoked`);
	}

	async function remove(t: IngestTokenSummary) {
		await deleteIngestToken(t.id);
		deleting = null;
		await invalidateAll();
		toasts.show(`${tokenTitle(t)} deleted`);
	}
</script>

<TopicPage id="tokens">
	{#snippet actions()}
		<button class="btn btn-primary btn-sm" onclick={() => (creating = true)}>
			<Plus size={16} /> New token
		</button>
	{/snippet}
	{#if sorted.length === 0}
		<p class="empty-row">No tokens yet.</p>
	{/if}
	{#each sorted as t (t.id)}
		<div class={['row', { revoked: t.revoked }]}>
			<div class="text">
				<span class="label">{tokenTitle(t)}</span>
				<span class="help">{tokenMeta(t)}</span>
			</div>
			<RowMenu label="Actions for {tokenTitle(t)}">
				{#if !t.revoked}
					<button role="menuitem" onclick={() => copy(t.token, 'Token')}>Copy token</button>
					<button
						role="menuitem"
						onclick={() => copy(uploadAddress(location.origin, t.token), 'Upload address')}
					>
						Copy Kobload upload address
					</button>
				{/if}
				<button role="menuitem" onclick={() => (renaming = t)}>Rename…</button>
				<hr />
				{#if t.revoked}
					<button role="menuitem" class="danger" onclick={() => (deleting = t)}>Delete…</button>
				{:else}
					<button role="menuitem" class="danger" onclick={() => (revoking = t)}>Revoke…</button>
				{/if}
			</RowMenu>
		</div>
	{/each}
</TopicPage>

{#if creating}
	<TokenDialog onClose={() => (creating = false)} />
{/if}
{#if renaming}
	{const t = $derived(renaming)}
	<NameDialog
		title="Rename token"
		label="Name"
		initial={t.name ?? ''}
		placeholder="Kobload"
		onSave={(n) => rename(t, n)}
		onClose={() => (renaming = null)}
	/>
{/if}
{#if revoking}
	{const t = $derived(revoking)}
	<Confirm
		title="Revoke {tokenTitle(t)}?"
		message="Anything using this token can no longer send files to kobbler. This cannot be undone; make a new token instead."
		confirmLabel="Revoke"
		onCancel={() => (revoking = null)}
		onConfirm={() => revoke(t)}
	/>
{/if}
{#if deleting}
	{const t = $derived(deleting)}
	<Confirm
		title="Delete {tokenTitle(t)}?"
		message="It no longer works, so this only removes it from the list."
		onCancel={() => (deleting = null)}
		onConfirm={() => remove(t)}
	/>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
	}
	.row:first-child {
		border-top: 0;
	}
	.revoked .label {
		color: var(--text-lo);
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
	}
	.empty-row {
		color: var(--text-lo);
		padding: 12px 0;
	}
</style>
