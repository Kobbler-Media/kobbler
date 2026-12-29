<script lang="ts">
	import type { BookCastCharacter, BookCastExchange } from '#lib/api/types.js';
	import { speakerHue } from './castCharacter.js';
	import { lineKey } from './castSuggest.js';

	interface Props {
		exchange: BookCastExchange;
		words: Map<string, string>;
		byId: Map<string, BookCastCharacter>;
		swapped: boolean;
		disabled: boolean;
		onAnswer: () => void;
		onSwap: () => void;
	}

	let { exchange, words, byId, swapped, disabled, onAnswer, onSwap }: Props = $props();
</script>

<section class="card" aria-label="Answer the whole exchange">
	<h3>Answer the whole exchange</h3>
	<p class="note">
		{swapped ? 'Swapped: the open lines now go the other way round.' : exchange.note}
	</p>
	<ol>
		{#each exchange.lines as l (lineKey(l))}
			<li>
				<span class="dot" style:--hue={speakerHue(l.character_id)}></span>
				<span class="who">{byId.get(l.character_id)?.name ?? 'Someone removed'}</span>
				<span class="words">{words.get(lineKey(l)) ?? ''}</span>
			</li>
		{/each}
	</ol>
	<div class="row">
		<button
			type="button"
			class="btn btn-primary"
			{disabled}
			onclick={onAnswer}
			aria-keyshortcuts="e"
		>
			Answer these {exchange.lines.length}
		</button>
		<button type="button" class="btn btn-ghost" {disabled} onclick={onSwap}>Swap the order</button>
	</div>
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 20px 22px;
		border-radius: var(--r3);
		background: var(--elev2);
		border: 1px solid var(--line);
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
	}
	.note {
		font-size: var(--fs-sm);
		color: var(--text-md);
		line-height: 1.5;
	}
	ol {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		font-size: var(--fs-sm);
	}
	.dot {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.who {
		flex: none;
		width: 96px;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.words {
		min-width: 0;
		color: var(--text-lo);
		font-family: Georgia, 'Iowan Old Style', serif;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
</style>
