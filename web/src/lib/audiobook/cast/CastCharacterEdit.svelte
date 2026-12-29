<script lang="ts">
	import type { BookCastCharacter } from '#lib/api/types.js';
	import CastCharacterForm from './CastCharacterForm.svelte';
	import CastNameMove from './CastNameMove.svelte';
	import CastVoiceChangeForm from './CastVoiceChangeForm.svelte';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		others: BookCastCharacter[];
		onChanged: () => void;
		onClose: () => void;
	}

	let { bookId, character, others, onChanged, onClose }: Props = $props();

	const ownVoice = $derived(character.narrator || (!character.pooled && !character.generic));
	const mergeable = $derived(others.filter((o) => !o.narrator && o.id !== character.id));
</script>

<div class="edit">
	{#key character.id}
		<CastCharacterForm {bookId} {character} {onChanged} {onClose} />
	{/key}
	{#if !character.narrator && character.names.length > 1}
		<CastNameMove {bookId} {character} others={mergeable} {onChanged} />
	{/if}
	{#if ownVoice}
		<CastVoiceChangeForm {bookId} {character} {onChanged} />
	{/if}
</div>

<style>
	.edit {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.edit :global(fieldset) {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin: 0;
		padding: 12px 14px 14px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
		min-width: 0;
	}
	.edit :global(legend) {
		font-size: var(--fs-sm);
		font-weight: 650;
		padding: 0 4px;
	}
	.edit :global(.grid) {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
		gap: 10px;
	}
	.edit :global(.row) {
		display: flex;
		gap: 8px;
		align-items: flex-end;
		flex-wrap: wrap;
	}
	.edit :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: var(--fs-xs);
		color: var(--text-lo);
		min-width: 0;
	}
	.edit :global(.cap) {
		text-transform: capitalize;
	}
	.edit :global(.grow) {
		flex: 1 1 200px;
	}
	.edit :global(.narrow) {
		width: 120px;
	}
	.edit :global(.spacer) {
		flex: 1;
	}
</style>
