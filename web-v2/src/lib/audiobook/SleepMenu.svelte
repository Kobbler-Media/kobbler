<script lang="ts">
	import Moon from '@lucide/svelte/icons/moon';
	import Check from '@lucide/svelte/icons/check';
	import { Menu } from '@koblibs/ui';
	import { audio, type SleepMode } from '#lib/state/audio.svelte.js';
	import { formatClock } from './timeline.js';

	let { placement = 'above' }: { placement?: 'above' | 'below' } = $props();
	let open = $state(false);

	const options: { mode: SleepMode; label: string }[] = [
		{ mode: 'off', label: 'Off' },
		{ mode: '15', label: '15 minutes' },
		{ mode: '30', label: '30 minutes' },
		{ mode: '45', label: '45 minutes' },
		{ mode: '60', label: '1 hour' },
		{ mode: 'chapter', label: 'End of chapter' },
		{ mode: 'idle', label: 'When I stop interacting' }
	];

	const badge = $derived(
		audio.sleep === 'off'
			? ''
			: audio.sleep === 'chapter'
				? 'Chapter end'
				: audio.sleep === 'idle'
					? `${audio.prefs.idleMinutes}m idle`
					: formatClock(audio.sleepLeft)
	);
</script>

<div class="anchor">
	<button
		class={['btn btn-quiet btn-sm', { on: audio.sleep !== 'off' }]}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label={badge ? `Sleep timer, ${badge}` : 'Sleep timer'}
		onclick={() => (open = !open)}
	>
		<Moon size={16} />
		{#if badge}<span class="badge">{badge}</span>{/if}
	</button>
	<Menu
		{open}
		onClose={() => (open = false)}
		label="Sleep timer"
		{placement}
		align="start"
		width="250px"
	>
		{#each options as o (o.mode)}
			<button
				role="menuitem"
				aria-current={audio.sleep === o.mode}
				onclick={() => {
					audio.setSleep(o.mode);
					open = false;
				}}
			>
				<span>{o.label}</span>
				{#if audio.sleep === o.mode}<Check size={16} />{/if}
			</button>
		{/each}
	</Menu>
</div>

<style>
	.anchor {
		position: relative;
	}
	.on {
		color: var(--action);
	}
	.badge {
		font-variant-numeric: tabular-nums;
	}
	button[role='menuitem'] {
		justify-content: space-between;
	}
</style>
