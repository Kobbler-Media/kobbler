<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { bibleText, partLabel } from './castCharacter.js';

	interface Props {
		character: BookCastCharacter;
		samples?: number;
		actions?: Snippet;
	}

	let { character, samples = 3, actions }: Props = $props();

	const traits = $derived(
		(['gender', 'age', 'accent'] as const)
			.map((f) => bibleText(character, f))
			.filter((t): t is string => t !== null)
	);
	const personality = $derived(bibleText(character, 'personality'));
	const otherNames = $derived(character.names.slice(1).filter((n) => n.lines > 0));
	const label = $derived(partLabel(character));
</script>

<div class="summary">
	<header>
		<h2>{character.name}</h2>
		{#if label}<span class="pill">{label}</span>{/if}
		{#if !character.narrator}
			<span class="muted count">
				{character.line_count}
				{character.line_count === 1 ? 'line' : 'lines'}
			</span>
		{/if}
		<span class="spacer"></span>
		{@render actions?.()}
	</header>
	{#if traits.length > 0}
		<ul class="traits">
			{#each traits as t, i (i)}<li>{t}</li>{/each}
		</ul>
	{/if}
	{#if personality}<p>{personality}</p>{/if}
	{#if otherNames.length > 0}
		<p class="muted">
			Also called
			{#each otherNames as n, i (n.name)}<strong>{n.name}</strong> ({n.lines}){i <
				otherNames.length - 1
					? ', '
					: ''}{/each}
		</p>
	{/if}
	{#if samples > 0 && character.samples.length > 0}
		<ul class="samples">
			{#each character.samples.slice(0, samples) as s, i (i)}<li>“{s}”</li>{/each}
		</ul>
	{/if}
</div>

<style>
	.summary {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	h2 {
		font-size: var(--fs-xl);
		overflow-wrap: anywhere;
	}
	.count {
		font-size: var(--fs-xs);
	}
	.spacer {
		flex: 1;
	}
	.traits {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.traits li {
		font-size: var(--fs-xs);
		padding: 3px 10px;
		border-radius: var(--pill);
		background: var(--elev2);
		text-transform: capitalize;
	}
	p {
		font-size: var(--fs-sm);
	}
	strong {
		color: var(--text-hi);
		font-weight: 550;
	}
	.samples {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0 0 0 12px;
		list-style: none;
		border-left: 2px solid var(--line);
		font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
		line-height: 1.5;
	}
</style>
