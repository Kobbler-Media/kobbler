<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import type { TtsStatus, UserVoicePreset } from '#lib/api/voices.js';
	import { SectionCard } from '@koblibs/ui';
	import { MAX_PRESETS } from './preset.js';
	import PresetEditor from './PresetEditor.svelte';
	import PresetRow from './PresetRow.svelte';

	let {
		presets,
		activeId,
		status
	}: { presets: UserVoicePreset[]; activeId: string | null; status: TtsStatus | null } = $props();

	/** 'new', a preset id, or null when the editor is closed. */
	let editing = $state<string | null>(null);
	const editingPreset = $derived(
		editing && editing !== 'new' ? (presets.find((p) => p.id === editing) ?? null) : null
	);
	const atLimit = $derived(presets.length >= MAX_PRESETS);
	const isBreeze = $derived(status?.engine === 'breeze');
	const voices = $derived(status?.voices ?? []);
</script>

<SectionCard {...section('voices')}>
	{#snippet actions()}
		<button
			class="btn btn-quiet btn-sm"
			disabled={atLimit}
			title={atLimit ? `You can keep up to ${MAX_PRESETS} presets` : undefined}
			onclick={() => (editing = 'new')}
		>
			New preset
		</button>
	{/snippet}
	{#if presets.length === 0}
		<p class="empty">
			No voice presets yet. Make one to pick a voice, speed{status?.supports_emotion
				? ' or a cloned voice'
				: ''} for read aloud.
		</p>
	{:else}
		{#each presets as p (p.id)}
			<PresetRow
				preset={p}
				active={p.id === activeId}
				{voices}
				{isBreeze}
				onedit={() => (editing = p.id)}
			/>
		{/each}
		{#if atLimit}<p class="limit">
				You have the most presets allowed ({MAX_PRESETS}). Delete one to add another.
			</p>{/if}
	{/if}
</SectionCard>

{#if editing === 'new' || editingPreset}
	{#key editing}
		<PresetEditor preset={editingPreset} {status} onClose={() => (editing = null)} />
	{/key}
{/if}

<style>
	.empty,
	.limit {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		padding: 12px 0;
	}
</style>
