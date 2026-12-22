<script lang="ts">
	import { getCastLineSuggestions } from '#lib/api/cast.js';
	import type { BookCastLineGuess, BookCastUnattributedLine } from '#lib/api/types.js';
	import { speakerHue } from './castCharacter.js';

	interface Props {
		bookId: string;
		line: BookCastUnattributedLine;
		answer: { name: string; hue: number | null } | undefined;
		busy: boolean;
		onPick: (characterId: string) => void;
		onRead: () => void;
		onChange: () => void;
	}

	let { bookId, line, answer, busy, onPick, onRead, onChange }: Props = $props();

	let guesses = $state<BookCastLineGuess[]>([]);

	$effect(() => {
		if (answer) return;
		let live = true;
		getCastLineSuggestions(bookId, line.segment_index, line.span_start)
			.then((r) => {
				if (live) guesses = r.suggestions.slice(0, 3);
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	});
</script>

<li class="item">
	<span class={['dot', { open: !answer }]} style:--hue={answer?.hue}></span>
	<p class="text">“{line.text ?? ''}”</p>
	{#if answer}
		<div class="acts">
			<span class="who">{answer.name}</span>
			<button type="button" class="ghost" disabled={busy} onclick={onChange}>Change</button>
		</div>
	{:else}
		<div class="acts">
			{#each guesses as g (g.character_id)}
				<button
					type="button"
					class="chip"
					disabled={busy}
					title={g.reason}
					onclick={() => onPick(g.character_id)}
				>
					<span class="dot" style:--hue={speakerHue(g.character_id)}></span>{g.name}
				</button>
			{/each}
			<button type="button" class="ghost link" onclick={onRead}>Read the page</button>
		</div>
	{/if}
</li>

<style>
	.item {
		display: flex;
		align-items: center;
		gap: 12px 16px;
		flex-wrap: wrap;
		padding: 14px 18px;
		border-top: 1px solid var(--line-soft);
	}
	.item:first-child {
		border-top: 0;
	}
	.dot {
		--hue: 0;
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.dot.open {
		background: var(--action);
	}
	.text {
		flex: 1 1 360px;
		min-width: 0;
		font-family: Georgia, 'Iowan Old Style', serif;
		font-size: 16px;
		line-height: 1.55;
		color: var(--text-hi);
	}
	.acts {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}
	.who {
		font-weight: 600;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		background: var(--elev2);
		font-weight: 600;
	}
	.chip .dot {
		width: 8px;
		height: 8px;
	}
	.chip:hover:not(:disabled) {
		border-color: var(--line);
	}
	.ghost {
		min-height: var(--hit);
		padding: 0 12px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-md);
	}
	.ghost.link {
		color: var(--action);
	}
	.ghost:hover:not(:disabled) {
		background: var(--elev2);
	}
</style>
