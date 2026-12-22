<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import { toasts } from '@koblibs/ui';

	let {
		label,
		value,
		id,
		hideLabel = false
	}: { label: string; value: string; id: string; hideLabel?: boolean } = $props();
	let input = $state<HTMLInputElement>();

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			toasts.show(`${label} copied`);
		} catch (e) {
			// No clipboard outside a secure context: leave it selected for Ctrl+C.
			input?.select();
			toasts.error('Could not copy. The text is selected, so copy it yourself', e);
		}
	}
</script>

<div class="field">
	<label for={id} class={{ 'sr-only': hideLabel }}>{label}</label>
	<div class="row">
		<input
			bind:this={input}
			{id}
			class="input"
			readonly
			{value}
			onfocus={(e) => e.currentTarget.select()}
		/>
		<button class="btn btn-quiet" type="button" onclick={copy}><Copy size={16} /> Copy</button>
	</div>
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	label {
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.row {
		display: flex;
		gap: 8px;
	}
	.input {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-sm);
		min-width: 0;
	}
</style>
