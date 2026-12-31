<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import Choice from '#lib/ui/Choice.svelte';
	import { isNarrowed, NO_NARROW, SCORES, YEARS, type Narrow } from './narrow.js';

	let {
		genres,
		value,
		onchange
	}: { genres: string[]; value: Narrow; onchange: (next: Narrow) => void } = $props();

	const choices = $derived([
		{ key: 'genre', label: 'Genre', options: genres.map((g) => ({ id: g, label: g })) },
		{ key: 'score', label: 'Score', options: SCORES },
		{ key: 'years', label: 'Year', options: YEARS }
	] as const);
</script>

<div class="bar" role="group" aria-label="Only films and shows">
	{#each choices as c (c.key)}
		<Choice
			label={c.label}
			options={[{ id: '', label: c.label }, ...c.options]}
			value={value[c.key]}
			on={!!value[c.key]}
			onchange={(v) => onchange({ ...value, [c.key]: v })}
		/>
	{/each}
	{#if isNarrowed(value)}
		<button class="icon-btn" aria-label="Clear the filters" onclick={() => onchange(NO_NARROW)}>
			<X size={16} />
		</button>
	{/if}
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 24px;
		flex: none;
		min-height: var(--hit);
		padding: 2px 14px;
		overflow-x: auto;
		scrollbar-width: none;
		border-bottom: 1px solid var(--line-soft);
	}
</style>
