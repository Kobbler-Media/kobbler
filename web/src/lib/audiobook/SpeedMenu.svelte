<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { Menu } from '@koblibs/ui';
	import { audio, SPEEDS } from '#lib/state/audio.svelte.js';

	interface Props {
		placement?: 'above' | 'below';
		/** Another player's rate; the audiobook player's by default. */
		rate?: number;
		speeds?: number[];
		onPick?: (rate: number) => void;
	}

	let {
		placement = 'above',
		rate,
		speeds = SPEEDS,
		onPick = (r) => audio.setRate(r)
	}: Props = $props();
	const current = $derived(rate ?? audio.rate);
	let open = $state(false);
	const label = (r: number) => `${r}x`;
</script>

<div class="anchor">
	<button
		class="btn btn-quiet btn-sm chip"
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label="Playback speed, {label(current)}"
		onclick={() => (open = !open)}
	>
		{label(current)}
	</button>
	<Menu
		{open}
		onClose={() => (open = false)}
		label="Playback speed"
		{placement}
		align="start"
		width="180px"
	>
		{#each speeds as r (r)}
			<button
				role="menuitem"
				aria-current={current === r}
				onclick={() => {
					onPick(r);
					open = false;
				}}
			>
				<span>{label(r)}</span>
				{#if current === r}<Check size={16} />{/if}
			</button>
		{/each}
	</Menu>
</div>

<style>
	.anchor {
		position: relative;
	}
	.chip {
		min-width: 64px;
		font-variant-numeric: tabular-nums;
	}
	button[role='menuitem'] {
		justify-content: space-between;
	}
</style>
