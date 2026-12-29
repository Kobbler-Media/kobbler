<script lang="ts">
	import Cast from '@lucide/svelte/icons/cast';
	import { onMount } from 'svelte';
	import { bookCast } from '#lib/cast/bookCast.js';
	import { castState } from '#lib/cast/state.svelte.js';
	import { audio } from '#lib/state/audio.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { size = 20 }: { size?: number } = $props();
	const label = $derived(
		bookCast.active ? `Stop playing on ${castState.deviceName ?? 'the other device'}` : 'Play on'
	);

	onMount(() => void castState.init(auth.me?.cast_receiver_app_id));
</script>

{#if castState.available}
	<button
		class={['icon-btn', { on: bookCast.active }]}
		aria-label={label}
		title={label}
		disabled={!bookCast.active && audio.loading && !audio.playing}
		onclick={() => (bookCast.active ? bookCast.stop() : void bookCast.request())}
	>
		<Cast {size} />
	</button>
{/if}

<style>
	.on {
		color: var(--action);
	}
</style>
