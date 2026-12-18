<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';

	let {
		id,
		value = $bindable(''),
		placeholder = '',
		disabled = false
	}: { id: string; value?: string; placeholder?: string; disabled?: boolean } = $props();
	let reveal = $state(false);
</script>

<span class="secret">
	<input
		{id}
		class="input"
		type={reveal ? 'text' : 'password'}
		autocomplete="off"
		spellcheck="false"
		{placeholder}
		{disabled}
		bind:value
	/>
	<button
		type="button"
		class="icon-btn"
		aria-label={reveal ? 'Hide' : 'Show'}
		aria-pressed={reveal}
		onclick={() => (reveal = !reveal)}
	>
		{#if reveal}<EyeOff size={18} />{:else}<Eye size={18} />{/if}
	</button>
</span>

<style>
	.secret {
		display: flex;
		align-items: center;
		gap: 4px;
		width: min(340px, 100%);
	}
	@media (max-width: 600px) {
		.secret {
			width: 100%;
		}
	}
</style>
