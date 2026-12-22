<script lang="ts">
	import Brain from '@lucide/svelte/icons/brain';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import type { CastLineSpeaker } from '#lib/api/cast.js';
	import type {
		BookCastCharacter,
		BookCastCharacterLine,
		BookCastSuggestion
	} from '#lib/api/types.js';
	import { firstPassName } from './castLines.js';
	import { changesSpeaker, lineKey } from './castSuggest.js';
	import CastSpeakerMenu from './CastSpeakerMenu.svelte';

	interface Props {
		line: BookCastCharacterLine;
		character: BookCastCharacter;
		speakers: BookCastCharacter[];
		byId: Map<string, BookCastCharacter>;
		suggestion: BookCastSuggestion | undefined;
		focused: boolean;
		selected: boolean;
		busy: boolean;
		onFocus: () => void;
		onToggle: () => void;
		onReassign: (to: CastLineSpeaker) => void;
		onAccept: (s: BookCastSuggestion) => void;
		onDismiss: (s: BookCastSuggestion) => void;
	}

	let {
		line,
		character,
		speakers,
		byId,
		suggestion,
		focused,
		selected,
		busy,
		onFocus,
		onToggle,
		onReassign,
		onAccept,
		onDismiss
	}: Props = $props();

	const guess = $derived(firstPassName(line, character));
</script>

<li class={['line', { focus: focused, picked: selected }]} data-line={lineKey(line)}>
	<input type="checkbox" aria-label="Select line" checked={selected} onchange={onToggle} />
	<button type="button" class="text" onclick={onFocus}>
		<span class="where">
			Ch. {line.chapter_index + 1}{line.chapter_title ? ` · ${line.chapter_title}` : ''}
		</span>
		<span class="quote">“{line.text ?? ''}”</span>
		{#if guess || line.source === 'user'}
			<span class="where">
				{[guess ? `First guess: ${guess}` : '', line.source === 'user' ? 'set by hand' : '']
					.filter(Boolean)
					.join(' · ')}
			</span>
		{/if}
	</button>
	{#if suggestion}
		{const s = $derived(suggestion)}
		{const moves = $derived(changesSpeaker(s, character.id))}
		<span class={['suggestion', { agrees: !moves }]} title={s.reason}>
			<Brain size={15} />
			{#if !moves}
				{s.speaker === 'unknown' ? "Can't tell" : 'Agrees'}
			{:else}
				{s.character_id ? (byId.get(s.character_id)?.name ?? s.speaker) : s.speaker}
				{#if !s.character_id}<em>new</em>{/if}
				<button
					type="button"
					class="icon-btn mini"
					disabled={busy}
					aria-label="Accept"
					onclick={() => onAccept(s)}
				>
					<Check size={16} />
				</button>
			{/if}
			<button type="button" class="icon-btn mini" aria-label="Dismiss" onclick={() => onDismiss(s)}>
				<X size={16} />
			</button>
		</span>
	{/if}
	<CastSpeakerMenu value={character.id} {speakers} disabled={busy} onPick={onReassign} />
</li>

<style>
	.line {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 10px;
		padding: 8px 12px;
		border: 1px solid transparent;
		border-radius: var(--r2);
		background: var(--elev1);
	}
	.line.focus {
		border-color: var(--action);
	}
	.line.picked {
		background: color-mix(in srgb, var(--action) 10%, var(--elev1));
	}
	input[type='checkbox'] {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		min-height: var(--hit);
		justify-content: center;
		text-align: left;
	}
	.quote {
		font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.where {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.suggestion {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: var(--fs-xs);
		padding: 0 2px 0 10px;
		border-radius: var(--pill);
		border: 1px solid var(--action);
		white-space: nowrap;
	}
	.suggestion.agrees {
		border-color: var(--line);
		color: var(--text-lo);
	}
	.mini {
		width: 36px;
		height: 36px;
	}
	@media (max-width: 640px) {
		.line {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.suggestion,
		.line > :global(.anchor) {
			grid-column: 2;
			justify-self: start;
		}
	}
</style>
