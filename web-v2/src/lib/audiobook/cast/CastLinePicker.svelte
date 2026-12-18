<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { getCastLineSuggestions } from '#lib/api/cast.js';
	import type { BookCastCharacter, BookCastLineGuess } from '#lib/api/types.js';
	import CastFindPicker from './CastFindPicker.svelte';
	import CastNewCharacter from './CastNewCharacter.svelte';
	import type { TextLine } from './castPages.js';
	import { answerOptions } from './castTriage.js';
	import CastWhoOptions from './CastWhoOptions.svelte';

	interface Props {
		bookId: string;
		line: TextLine;
		characters: BookCastCharacter[];
		/** Open lines straight after this one that an answer can alternate through. */
		altCount: number;
		alt: boolean;
		busy: boolean;
		onPick: (characterId: string | null) => void;
		onNotSpoken: () => void;
		onNew: (name: string) => void;
		onClose: () => void;
	}

	let {
		bookId,
		line,
		characters,
		altCount,
		alt = $bindable(),
		busy,
		onPick,
		onNotSpoken,
		onNew,
		onClose
	}: Props = $props();

	let guesses = $state<BookCastLineGuess[]>([]);
	let adding = $state(false);

	const open = $derived(line.character_id === null && !line.not_speech && line.source !== 'user');
	const options = $derived(
		answerOptions(guesses, characters)
			.filter((o) => o.character_id !== null)
			.slice(0, 4)
			.map((o) => ({ ...o, best: o.best && open }))
	);

	$effect(() => {
		let live = true;
		getCastLineSuggestions(bookId, line.segment_index, line.span_start)
			.then((r) => {
				if (live) guesses = r.suggestions;
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	});
</script>

<div class="picker" role="dialog" aria-label="Who says this">
	<div class="top">
		<span class="ask">Who says the highlighted line?</span>
		<button type="button" class="icon-btn" aria-label="Close" onclick={onClose}>
			<X size={18} />
		</button>
	</div>
	{#if adding}
		<CastNewCharacter
			disabled={busy}
			action="Add and answer"
			onAdd={onNew}
			onCancel={() => (adding = false)}
		/>
	{:else}
		<CastFindPicker {characters} disabled={busy} onPick={(c) => onPick(c.id)}>
			{#snippet idle()}
				<CastWhoOptions
					{options}
					current={line.character_id}
					disabled={busy}
					onPick={(o) => onPick(o.character_id)}
				/>
			{/snippet}
		</CastFindPicker>
		<div class="acts">
			<button type="button" class="ghost" disabled={busy} onclick={() => onPick(null)}>
				Narrator
			</button>
			<button type="button" class="ghost" disabled={busy} onclick={onNotSpoken}>
				Not said aloud
			</button>
			<button type="button" class="ghost" disabled={busy} onclick={() => (adding = true)}>
				Someone new
			</button>
		</div>
		{#if altCount > 0}
			<label class="alt">
				<span class="check-hit"><input type="checkbox" bind:checked={alt} /></span>
				<span>
					Then alternate the {altCount === 1 ? 'open line' : `${altCount} open lines`} after it
				</span>
			</label>
		{/if}
	{/if}
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-width: 460px;
		margin-top: 6px;
		padding: 10px;
		border-radius: var(--r3);
		background: var(--elev2);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
		font-family: var(--font);
		font-size: var(--fs-md);
		line-height: 1.3;
	}
	.top {
		display: none;
		align-items: center;
		gap: 8px;
	}
	.ask {
		flex: 1;
		font-family: var(--font-display);
		font-size: var(--fs-lg);
		font-weight: 700;
	}
	.picker :global(.input) {
		background: var(--elev1);
	}
	.picker :global(.opt) {
		min-height: 50px;
		background: none;
		border-color: transparent;
	}
	.picker :global(.opt:hover:not(:disabled)),
	.picker :global(.opt.on) {
		background: var(--elev3);
	}
	.acts {
		display: flex;
		gap: 4px;
		padding-top: 6px;
		border-top: 1px solid var(--line-soft);
	}
	.ghost {
		flex: 1;
		min-height: var(--hit);
		border-radius: var(--r2);
		font-weight: 600;
		color: var(--text-md);
	}
	.ghost:hover:not(:disabled) {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.alt {
		display: flex;
		align-items: center;
		gap: 2px;
		padding-right: 10px;
		border-radius: var(--r2);
		background: var(--elev1);
		font-size: var(--fs-sm);
		cursor: pointer;
	}
	@media (max-width: 700px) {
		.picker {
			position: fixed;
			inset: auto 0 0 0;
			z-index: var(--z-modal);
			max-width: none;
			max-height: 80dvh;
			overflow-y: auto;
			margin: 0;
			padding: 10px 16px calc(16px + env(safe-area-inset-bottom, 0px));
			border-radius: var(--r4) var(--r4) 0 0;
			border-width: 1px 0 0;
		}
		.top {
			display: flex;
		}
	}
</style>
