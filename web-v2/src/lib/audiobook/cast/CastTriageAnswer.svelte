<script lang="ts">
	import type { BookCastCharacter, BookCastUnattributedLine } from '#lib/api/types.js';
	import { chapterName, type AnswerOption } from './castTriage.js';
	import CastFindPicker from './CastFindPicker.svelte';
	import CastNewCharacter from './CastNewCharacter.svelte';
	import CastWhoOptions from './CastWhoOptions.svelte';

	interface Props {
		line: BookCastUnattributedLine;
		options: AnswerOption[];
		loading: boolean;
		characters: BookCastCharacter[];
		shared: { speaker: string; lines: number } | null;
		applyAll: boolean;
		busy: boolean;
		canUndo: boolean;
		adding: 'new' | 'anyone' | null;
		onPick: (characterId: string | null) => void;
		onNew: (name: string) => void;
		onNotSpoken: () => void;
		onSkip: () => void;
		onUndo: () => void;
	}

	let {
		line,
		options,
		loading,
		characters,
		shared,
		applyAll = $bindable(),
		busy,
		canUndo,
		adding = $bindable(),
		onPick,
		onNew,
		onNotSpoken,
		onSkip,
		onUndo
	}: Props = $props();
</script>

<section class="answer" aria-label="Answer">
	<span class="grip" aria-hidden="true"></span>
	<p class="where">
		{chapterName(line.chapter_index, line.chapter_title)} · highlighted on the page
	</p>
	<p class="quote">“{line.text ?? ''}”</p>
	{#if line.cue}<p class="cue">Said <em>{line.cue}</em></p>{/if}
	{#if shared}
		<label class="all">
			<span class="check-hit"><input type="checkbox" bind:checked={applyAll} /></span>
			<span>Answer all {shared.lines} lines the first read gave to “{shared.speaker}”</span>
		</label>
	{/if}
	<div class="ask">
		<span class="who wide">Who says it?</span>
		<span class="who narrow">Who says the highlighted line?</span>
		<span class="hint">Press a number, or click</span>
	</div>
	{#if loading && options.length <= 1}
		<p class="muted">Working out who is likely…</p>
	{/if}
	<CastWhoOptions {options} keys disabled={busy} onPick={(o) => onPick(o.character_id)} />
	{#if adding === 'new'}
		<CastNewCharacter
			suggested={shared?.speaker ?? ''}
			disabled={busy}
			onAdd={onNew}
			onCancel={() => (adding = null)}
		/>
	{:else if adding === 'anyone'}
		<div class="anyone">
			<CastFindPicker {characters} autofocus disabled={busy} onPick={(c) => onPick(c.id)} />
			<button type="button" class="btn btn-ghost btn-sm" onclick={() => (adding = null)}>
				Cancel
			</button>
		</div>
	{:else}
		<div class="more">
			<button
				type="button"
				class="new"
				disabled={busy}
				onclick={() => (adding = 'new')}
				aria-keyshortcuts="n"
			>
				Someone new
			</button>
			<button
				type="button"
				class="any"
				disabled={busy}
				onclick={() => (adding = 'anyone')}
				aria-keyshortcuts="a"
			>
				Anyone in the cast
			</button>
		</div>
	{/if}
	<div class="foot">
		<button type="button" class="ghost" disabled={busy} onclick={onSkip} aria-keyshortcuts="s">
			Skip for now
		</button>
		<button type="button" class="ghost" disabled={busy} onclick={onNotSpoken} aria-keyshortcuts="x">
			Not said aloud
		</button>
		<span class="spacer"></span>
		{#if canUndo}<button
				type="button"
				class="ghost undo"
				disabled={busy}
				onclick={onUndo}
				aria-keyshortcuts="u"
			>
				Undo
			</button>{/if}
	</div>
</section>

<style>
	.answer {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 22px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.grip {
		display: none;
	}
	.where {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.quote {
		font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
		font-size: 21px;
		line-height: 1.5;
	}
	.cue {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.cue em {
		color: var(--text-md);
	}
	.all {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: -6px 0 -6px -12px;
		font-size: var(--fs-sm);
		color: var(--text-md);
		cursor: pointer;
	}
	.ask {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding-top: 4px;
	}
	.who {
		font-weight: 600;
	}
	.narrow {
		display: none;
	}
	.hint {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.more {
		display: flex;
		gap: 8px;
	}
	.more button {
		flex: 1;
		min-height: 48px;
		border-radius: var(--r3);
		color: var(--text-md);
		font-weight: 600;
	}
	.new {
		border: 1px dashed var(--line);
	}
	.any {
		border: 1px solid var(--line-soft);
	}
	.more button:hover:not(:disabled) {
		background: var(--elev2);
		color: var(--text-hi);
	}
	.anyone {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
	}
	.anyone > :global(.find) {
		align-self: stretch;
	}
	.foot {
		display: flex;
		gap: 4px;
		flex-wrap: wrap;
		padding-top: 10px;
		border-top: 1px solid var(--line-soft);
	}
	.ghost {
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		color: var(--text-md);
		font-weight: 600;
	}
	.ghost:hover:not(:disabled) {
		background: var(--elev2);
	}
	.ghost.undo {
		color: var(--action);
	}
	.spacer {
		flex: 1;
	}
	@media (hover: none) {
		.hint {
			display: none;
		}
	}
	@media (max-width: 700px) {
		.answer {
			gap: 10px;
			padding: 10px 16px calc(16px + env(safe-area-inset-bottom, 0px));
			border-radius: var(--r4) var(--r4) 0 0;
			border-width: 1px 0 0;
			box-shadow: var(--shadow-lift);
		}
		.grip {
			display: block;
			align-self: center;
			width: 40px;
			height: 4px;
			border-radius: var(--pill);
			background: var(--line);
		}
		.where,
		.quote,
		.hint {
			display: none;
		}
		.wide {
			display: none;
		}
		.narrow {
			display: inline;
			font-family: var(--font-display);
			font-size: var(--fs-lg);
			font-weight: 700;
		}
		.answer :global(.opt:nth-child(n + 4):not(:last-child)) {
			display: none;
		}
		.foot {
			border: 0;
			padding: 0;
		}
		.foot .ghost {
			flex: 1;
		}
		.spacer {
			display: none;
		}
	}
</style>
