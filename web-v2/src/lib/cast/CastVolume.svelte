<script lang="ts">
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import { castState } from './state.svelte.js';
</script>

<label>
	<Volume2 size={20} aria-hidden="true" />
	<input
		type="range"
		min="0"
		max="1"
		step="0.05"
		aria-label="Volume on {castState.deviceName ?? 'the other screen'}"
		value={castState.volume}
		oninput={(e) => castState.setVolume(Number(e.currentTarget.value))}
	/>
</label>

<style>
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
	}
	input {
		flex: 1;
		min-width: 0;
		accent-color: var(--action);
	}
</style>
