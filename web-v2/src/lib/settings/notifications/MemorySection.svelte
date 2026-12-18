<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { invalidateAll } from '$app/navigation';
	import { deleteChatFact, forgetChatMemory } from '#lib/api/chat.js';
	import type { ChatMemoryResponse, ChatMemoryUser, ChatProfileFact } from '#lib/api/types.js';
	import { ago, stamp } from '#lib/manage/time.js';
	import { ActionRow, SectionCard, SettingRow, toasts, Confirm } from '@koblibs/ui';
	import FactDialog from './FactDialog.svelte';
	import { personLabel } from './identities.js';
	import { forgetResultLine, groupFacts, usageLine } from './memory.js';

	let { memory, people }: { memory: ChatMemoryResponse; people: ChatMemoryUser[] } = $props();

	let adding = $state(false);
	let editing = $state<ChatProfileFact | undefined>();
	let deleting = $state<ChatProfileFact | undefined>();
	const atCap = $derived(memory.facts.length >= memory.max_facts);

	async function remove(f: ChatProfileFact) {
		try {
			await deleteChatFact(f.id);
		} catch (e) {
			toasts.error('Could not forget that', e);
			throw e;
		}
		deleting = undefined;
		await invalidateAll();
		toasts.show('Forgotten');
	}

	async function forgetAll(): Promise<string> {
		const r = await forgetChatMemory();
		await invalidateAll();
		return forgetResultLine(r);
	}
</script>

<SectionCard {...section('memory')}>
	{#snippet actions()}
		<button class="btn btn-quiet btn-sm" disabled={atCap} onclick={() => (adding = true)}>
			Add
		</button>
	{/snippet}

	<h3 class="sub">About you · {memory.facts.length} of {memory.max_facts}</h3>
	{#each groupFacts(memory.facts) as g (g.kind)}
		{#each g.facts as f (f.id)}
			<SettingRow
				label={f.value}
				help="{g.label}{f.created_at ? ` · learned ${ago(f.created_at)}` : ''}"
			>
				<button class="btn btn-quiet btn-sm" onclick={() => (editing = f)}>Edit</button>
				<button class="btn btn-quiet btn-sm danger" onclick={() => (deleting = f)}>Forget</button>
			</SettingRow>
		{/each}
	{:else}
		<p class="muted empty-row">
			Nothing yet. It picks things up as you talk to it, or add one yourself.
		</p>
	{/each}
	{#if atCap}<p class="muted note">That is as many as it keeps. Forget one to make room.</p>{/if}

	{#if memory.summaries.length}
		<h3 class="sub">Your recent conversations</h3>
		{#each memory.summaries as s (s.id)}
			<SettingRow label={s.summary} help="{s.transport} · {stamp(s.closed_at ?? s.created_at)}" />
		{/each}
	{/if}

	{#if people.length}
		<h3 class="sub">Who uses the assistant</h3>
		{#each people as p (p.user_id)}
			<SettingRow
				label={personLabel(p)}
				help="{usageLine(p)}{p.last_seen ? ` · last seen ${ago(p.last_seen)}` : ''}"
			/>
		{/each}
	{/if}

	<ActionRow
		label="Forget everything about you"
		help="Deletes every message, conversation summary and remembered fact of yours. Other people's are untouched."
		button="Forget everything"
		danger
		confirm={{
			title: 'Forget everything?',
			message:
				'Every chat message, conversation summary and remembered fact of yours is deleted. This cannot be undone.',
			confirmLabel: 'Forget everything'
		}}
		run={forgetAll}
	/>
</SectionCard>

{#if adding}<FactDialog onClose={() => (adding = false)} />{/if}
{#if editing}<FactDialog fact={editing} onClose={() => (editing = undefined)} />{/if}
{#if deleting}
	{@const d = deleting}
	<Confirm
		title="Forget this?"
		message="“{d.value}” is removed from what the assistant remembers."
		confirmLabel="Forget"
		onCancel={() => (deleting = undefined)}
		onConfirm={() => remove(d)}
	/>
{/if}

<style>
	.sub {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		font-weight: 600;
		margin-top: 12px;
	}
	.empty-row,
	.note {
		padding: 8px 0 12px;
		font-size: var(--fs-sm);
	}
	.danger {
		color: var(--err);
	}
</style>
