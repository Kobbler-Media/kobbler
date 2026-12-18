<script lang="ts">
	import type { Snippet } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import X from '@lucide/svelte/icons/x';

	interface Props {
		label: string;
		playing: boolean;
		starting: boolean;
		note?: string;
		onToggle: () => void;
		onStop: () => void;
		/** Speed, voice and other controls for this kind of listening. */
		children?: Snippet;
	}

	let { label, playing, starting, note = '', onToggle, onStop, children }: Props = $props();
</script>

<div class="listen" role="region" aria-label={label}>
	<button
		class="play"
		aria-label={playing ? 'Pause' : 'Play'}
		disabled={starting}
		onclick={onToggle}
	>
		{#if playing}<Pause size={22} />{:else}<Play size={22} />{/if}
	</button>
	<div class="what">
		<span class="label">{label}</span>
		<span class="note" role="status">{starting ? 'Starting…' : note}</span>
	</div>
	<div class="extra">{@render children?.()}</div>
	<button class="tb" aria-label="Stop listening" onclick={onStop}><X size={20} /></button>
</div>

<style>
	.listen {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0 12px 10px;
		padding: 6px 8px 6px 6px;
		border-radius: var(--r4);
		background: var(--elev1);
		color: var(--text-hi);
		box-shadow: var(--shadow-lift);
	}
	.play {
		display: grid;
		place-items: center;
		flex: none;
		width: var(--hit);
		height: var(--hit);
		border-radius: var(--pill);
		background: var(--action);
		color: var(--on-action);
	}
	.play:disabled {
		opacity: 0.6;
	}
	.what {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
		line-height: 1.25;
	}
	.label {
		font-weight: 650;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.note {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.note:empty {
		display: none;
	}
	.extra {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.tb {
		display: grid;
		place-items: center;
		flex: none;
		width: var(--hit);
		height: var(--hit);
		border-radius: var(--pill);
		color: var(--text-md);
	}
	.tb:hover {
		background: var(--elev2);
		color: var(--text-hi);
	}
</style>
