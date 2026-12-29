<script lang="ts">
	import Cast from '@lucide/svelte/icons/cast';
	import { bookCast } from '#lib/cast/bookCast.js';
	import CastVolume from '#lib/cast/CastVolume.svelte';
	import { castState } from '#lib/cast/state.svelte.js';
</script>

<section class="panel" aria-label="Casting">
	<p><Cast size={18} aria-hidden="true" />Playing on {castState.deviceName ?? 'another device'}</p>
	<CastVolume />
	<button class="btn btn-quiet btn-sm" onclick={() => bookCast.stop()}>Stop casting</button>
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px 16px;
		border-radius: var(--r2);
		background: var(--elev1);
	}
	p {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--action);
		font-weight: 600;
	}
</style>
