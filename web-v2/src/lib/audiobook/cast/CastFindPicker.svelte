<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { speakerHue } from './castCharacter.js';
	import { matches } from './castRoster.js';

	interface Props {
		characters: BookCastCharacter[];
		label?: string;
		disabled?: boolean;
		/** Focus the search box when shown. */
		autofocus?: boolean;
		onPick: (c: BookCastCharacter) => void;
		/** Shown instead of the whole cast until something is typed. */
		idle?: Snippet;
	}

	let {
		characters,
		label = 'Find anyone in the cast',
		disabled = false,
		autofocus = false,
		onPick,
		idle
	}: Props = $props();

	const MOST = 30;
	let query = $state('');
	let input = $state<HTMLInputElement>();
	const found = $derived(
		characters
			.filter((c) => !c.narrator && matches(c, query))
			.toSorted((a, b) => b.line_count - a.line_count)
			.slice(0, MOST)
	);

	$effect(() => {
		if (autofocus) input?.focus();
	});
</script>

<div class="find">
	<input
		bind:this={input}
		class="input"
		type="search"
		placeholder={label}
		aria-label={label}
		bind:value={query}
		{disabled}
		onkeydown={(e) => {
			if (e.key === 'Enter' && found[0]) {
				e.preventDefault();
				onPick(found[0]);
			}
		}}
	/>
	{#if idle && !query.trim()}
		{@render idle()}
	{:else}
		<ul class="list">
			{#each found as c (c.id)}
				<li>
					<button type="button" class="who" {disabled} onclick={() => onPick(c)}>
						<span class="dot" style:--hue={speakerHue(c.id)}></span>
						<span class="name">{c.name}</span>
						<span class="n">{c.line_count === 1 ? '1 line' : `${c.line_count} lines`}</span>
					</button>
				</li>
			{:else}
				<li class="none">Nobody called “{query}”.</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.find {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-height: min(40vh, 320px);
		overflow-y: auto;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: var(--hit);
		padding: 0 10px;
		border-radius: var(--r2);
		text-align: left;
	}
	.who:hover:not(:disabled),
	.who:focus-visible {
		background: var(--elev2);
	}
	.dot {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.n,
	.none {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.none {
		padding: 8px 10px;
	}
</style>
