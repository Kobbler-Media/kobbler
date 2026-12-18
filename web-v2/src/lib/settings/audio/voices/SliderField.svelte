<script lang="ts">
	import { advanced } from '@koblibs/ui';

	let {
		id,
		label,
		help = '',
		field,
		value,
		min,
		max,
		step,
		fallback,
		digits = 2,
		nullable = true,
		onchange
	}: {
		id: string;
		label: string;
		help?: string;
		/** API field name, shown in the Advanced view. */
		field?: string;
		value: number | null;
		min: number;
		max: number;
		step: number;
		/** Where the slider sits while the value is unset. */
		fallback: number;
		digits?: number;
		nullable?: boolean;
		onchange: (v: number | null) => void;
	} = $props();
</script>

<div class="field">
	<div class="top">
		<label for={id}>{label}</label>
		<span class="val">{value == null ? 'Default' : value.toFixed(digits)}</span>
		{#if nullable && value != null}
			<button type="button" class="reset" onclick={() => onchange(null)}>Reset</button>
		{/if}
	</div>
	<input
		{id}
		type="range"
		{min}
		{max}
		{step}
		value={value ?? fallback}
		oninput={(e) => onchange(Number(e.currentTarget.value))}
	/>
	{#if help}<p class="help">{help}</p>{/if}
	{#if field && advanced.on}<code class="key">{field}</code>{/if}
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 32px;
	}
	label {
		font-weight: 600;
	}
	.val {
		margin-left: auto;
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-variant-numeric: tabular-nums;
	}
	.reset {
		min-height: 32px;
		padding: 0 10px;
		border-radius: var(--pill);
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.reset:hover {
		background: var(--elev2);
	}
	input {
		width: 100%;
		min-height: 32px;
		accent-color: var(--action);
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.key {
		font-size: var(--fs-xs);
		color: var(--text-xlo);
	}
</style>
