<script lang="ts">
	import type { Option } from './query.js';

	/** One of a few, all of them in view. */
	let {
		label,
		options,
		value,
		onchange
	}: {
		label: string;
		options: readonly Option[];
		value: string;
		onchange: (id: string) => void;
	} = $props();
</script>

<div class="pills" role="radiogroup" aria-label={label}>
	{#each options as o (o.id)}
		<button
			type="button"
			role="radio"
			aria-checked={value === o.id}
			onclick={() => value !== o.id && onchange(o.id)}
		>
			{o.label}
		</button>
	{/each}
</div>

<style>
	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	button {
		min-height: 36px;
		padding: 0 14px;
		border-radius: var(--pill);
		background: var(--elev2);
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
		white-space: nowrap;
	}
	button:hover {
		color: var(--text-hi);
	}
	button[aria-checked='true'] {
		background: var(--text-hi);
		color: var(--bg);
	}
	@media (pointer: coarse) {
		button {
			min-height: 40px;
		}
	}
</style>
