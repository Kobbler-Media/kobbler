<script lang="ts">
	interface Props {
		suggested?: string;
		action?: string;
		disabled?: boolean;
		onAdd: (name: string) => void;
		onCancel: () => void;
	}

	let {
		suggested = '',
		action = 'Add to the cast and answer',
		disabled = false,
		onAdd,
		onCancel
	}: Props = $props();

	// svelte-ignore state_referenced_locally
	let name = $state(suggested);
	let input = $state<HTMLInputElement>();

	$effect(() => {
		input?.focus();
		input?.select();
	});

	function add() {
		const n = name.trim();
		if (n) onAdd(n);
	}
</script>

<div class="new">
	<label class="field">
		<span>Name the new character</span>
		<input
			bind:this={input}
			class="input"
			bind:value={name}
			onkeydown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					add();
				} else if (e.key === 'Escape') {
					e.preventDefault();
					onCancel();
				}
			}}
		/>
	</label>
	<div class="row">
		<button
			type="button"
			class="btn btn-quiet grow"
			disabled={disabled || !name.trim()}
			onclick={add}
		>
			{action}
		</button>
		<button type="button" class="btn btn-ghost" onclick={onCancel}>Cancel</button>
	</div>
</div>

<style>
	.new {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: var(--r3);
		border: 1px solid var(--line);
		background: var(--elev2);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.input {
		background: var(--elev1);
		font-size: max(16px, var(--fs-md));
	}
	.row {
		display: flex;
		gap: 8px;
	}
	.grow {
		flex: 1;
	}
</style>
