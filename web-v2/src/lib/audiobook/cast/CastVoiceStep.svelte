<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import {
		approveCastVoice,
		removeCastVoiceChange,
		unapproveCastVoice,
		updateCastVoice
	} from '#lib/api/cast.js';
	import type {
		BookCastCharacter,
		BookCastPresetChoice,
		BookCastTake,
		BookCastVoice
	} from '#lib/api/types.js';
	import { act } from './castAct.js';
	import { approval, isDesigned, voiceTitle, type Take } from './castTakes.js';
	import CastAudition from './CastAudition.svelte';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		voice: BookCastVoice;
		presets: BookCastPresetChoice[];
		onChanged: () => void;
		onApproved?: () => void;
	}

	let { bookId, character, voice, presets, onChanged, onApproved }: Props = $props();

	let busy = $state(false);
	// Re-derived from the voice after every save, so an edit in progress resets when the server answers.
	let description = $derived(voice.description ?? '');
	const designed = $derived(isDesigned(voice));
	const choice = $derived(designed ? '' : (voice.preset_id ?? ''));
	const approved = $derived(voice.approved_at !== null);
	const dirty = $derived(description.trim() !== (voice.description ?? ''));

	async function run(
		work: () => Promise<unknown>,
		failed: string,
		done?: string
	): Promise<boolean> {
		busy = true;
		const ok = await act(work, failed, done);
		busy = false;
		if (ok) onChanged();
		return ok;
	}

	async function approve(take: Take | null, line: BookCastTake | null, withCue: boolean) {
		const body = approval(take, line, withCue);
		const ok = await run(
			() => approveCastVoice(bookId, character.id, voice.from_chapter, body),
			'Could not approve the voice',
			`${character.name}'s voice approved`
		);
		if (ok) onApproved?.();
	}
</script>

<div class={['voice', { approved }]}>
	<div class="head">
		<h3>{voiceTitle(voice)}</h3>
		{#if approved}<span class="pill ok"><Check size={14} /> Approved</span>{/if}
		<span class="spacer"></span>
		{#if approved}
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() =>
					run(
						() => unapproveCastVoice(bookId, character.id, voice.from_chapter),
						'Could not take the approval back'
					)}
			>
				Unapprove
			</button>
		{/if}
		{#if voice.from_chapter > 0}
			<button
				type="button"
				class="btn btn-quiet btn-sm danger-text"
				disabled={busy}
				onclick={() =>
					run(
						() => removeCastVoiceChange(bookId, character.id, voice.from_chapter),
						'Could not remove the voice change',
						'Voice change removed'
					)}
			>
				Remove change
			</button>
		{/if}
	</div>

	<div class="stage">
		<span class="num">1</span>
		<div class="body">
			<h3>How they sound</h3>
			<label class="field">
				<span>Voice from</span>
				<select
					class="select"
					value={choice}
					disabled={busy}
					onchange={(e) =>
						run(
							() =>
								updateCastVoice(bookId, character.id, voice.from_chapter, {
									preset_id: e.currentTarget.value || null
								}),
							'Could not change the voice'
						)}
				>
					<option value="">
						A description{voice.preset_name && designed ? ` (${voice.preset_name})` : ''}
					</option>
					{#each presets as p (p.id)}
						<option value={p.id}>Preset: {p.name}{p.has_clip ? ' (clone)' : ''}</option>
					{/each}
				</select>
			</label>
			{#if designed}
				<textarea
					class="input"
					rows="3"
					bind:value={description}
					disabled={busy}
					aria-label="Voice description"></textarea>
				{#if dirty}
					<div class="row">
						<button
							type="button"
							class="btn btn-quiet btn-sm"
							disabled={busy || !description.trim()}
							onclick={() =>
								run(
									() => updateCastVoice(bookId, character.id, voice.from_chapter, { description }),
									'Could not save the description'
								)}
						>
							Save description
						</button>
						{#if approved}<span class="muted small">
								Saving takes the approval back; approve a new take after.
							</span>{/if}
					</div>
				{/if}
			{:else if !approved}
				<div class="row">
					<button
						type="button"
						class="btn btn-primary btn-sm"
						disabled={busy}
						onclick={() => approve(null, null, false)}
					>
						Approve this preset
					</button>
				</div>
			{/if}
		</div>
	</div>

	<CastAudition
		{bookId}
		{voice}
		{designed}
		{approved}
		{busy}
		onApprove={(t, l, cue) => approve(t, l, cue)}
	/>
</div>

<style>
	.voice {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 16px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		background: var(--elev1);
		min-width: 0;
	}
	.voice.approved {
		border-color: color-mix(in srgb, var(--ok) 55%, var(--line-soft));
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.pill.ok {
		color: var(--ok);
	}
	.danger-text {
		color: var(--err);
	}
	.voice :global(h3) {
		font-size: var(--fs-md);
	}
	.voice :global(.spacer) {
		flex: 1;
	}
	.voice :global(.stage) {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr);
		gap: 12px;
	}
	.voice :global(.num) {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--elev2);
		font-size: var(--fs-xs);
		font-weight: 700;
		color: var(--text-lo);
	}
	.voice :global(.body) {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}
	.voice :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.voice :global(.row) {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.voice :global(.small) {
		font-size: var(--fs-xs);
	}
	.voice :global(.choices) {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.voice :global(.choice) {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		column-gap: 10px;
		align-items: baseline;
		min-height: var(--hit);
		padding: 10px 12px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
		cursor: pointer;
	}
	.voice :global(.choice.picked) {
		border-color: var(--action);
		background: color-mix(in srgb, var(--action) 8%, transparent);
	}
	.voice :global(.choice input) {
		grid-row: span 2;
		accent-color: var(--action);
	}
	.voice :global(.quote) {
		font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.voice :global(.meta) {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.voice :global(.check) {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		font-size: var(--fs-sm);
	}
	.voice :global(.check input) {
		accent-color: var(--action);
	}
	.voice :global(.takes) {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.voice :global(.takes li) {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.voice :global(.takes audio) {
		height: 40px;
		max-width: 100%;
	}
	.voice :global(.label) {
		font-size: var(--fs-xs);
		min-width: 48px;
	}
	.voice :global(.err) {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
