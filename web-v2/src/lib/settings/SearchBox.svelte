<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import { settingsQuery } from './search-box.svelte.js';
</script>

<label>
	<Search size={18} aria-hidden="true" />
	<input
		type="search"
		placeholder="Find a setting"
		aria-label="Find a setting"
		autocomplete="off"
		bind:value={settingsQuery.text}
		onkeydown={(e) => e.key === 'Escape' && (settingsQuery.text = '')}
	/>
</label>

<style>
	label {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		padding: 0 12px;
		border-radius: var(--pill);
		background: var(--elev1);
		border: 1px solid var(--line);
		color: var(--text-lo);
	}
	label:focus-within {
		border-color: var(--action);
	}
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		border: 0;
		background: none;
		color: var(--text-hi);
		font: inherit;
		outline: none;
	}
</style>
