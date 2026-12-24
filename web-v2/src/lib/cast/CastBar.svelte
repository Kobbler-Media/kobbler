<script lang="ts">
	import Bar from '#lib/player/ui/Bar.svelte';
	import { formatClock } from '#lib/player/timeline.js';
	import type { Handed } from './remote.svelte.js';
	import { castState } from './state.svelte.js';

	let { now }: { now: Handed } = $props();
	const at = $derived(castState.media?.currentTime ?? 0);
	const duration = $derived(castState.media?.duration || now.duration);
</script>

{#if now.live}
	<p>Live</p>
{:else}
	<Bar
		start={0}
		end={duration}
		value={at}
		from={0}
		ready={at}
		left={formatClock(at)}
		right={formatClock(duration)}
		say={(t) => `${formatClock(t)} of ${formatClock(duration)}`}
		tip={(t) => ({ text: formatClock(t) })}
		onseek={(t) => castState.seek(t)}
	/>
{/if}

<style>
	p {
		color: var(--text-md);
		font-weight: 600;
	}
</style>
