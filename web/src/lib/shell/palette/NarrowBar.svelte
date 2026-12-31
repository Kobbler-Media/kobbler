<script lang="ts">
	import X from '@lucide/svelte/icons/x';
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
		<select
			class={{ on: !!value[c.key] }}
			aria-label={c.label}
			value={value[c.key]}
			onchange={(e) => onchange({ ...value, [c.key]: e.currentTarget.value })}
		>
			<option value="">{c.label}</option>
			{#each c.options as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
		</select>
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
		gap: 4px;
		flex: none;
		min-height: var(--hit);
		padding: 2px 14px;
		overflow-x: auto;
		scrollbar-width: none;
		border-bottom: 1px solid var(--line-soft);
	}
	select {
		flex: none;
		max-width: 180px;
		field-sizing: content;
		height: 34px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--pill);
		background: transparent;
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	select:hover {
		background: var(--elev2);
	}
	.on {
		color: var(--action);
	}
	option {
		background: var(--elev2);
		color: var(--text-hi);
	}
</style>
