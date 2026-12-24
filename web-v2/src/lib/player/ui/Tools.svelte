<script lang="ts">
	import Cast from '@lucide/svelte/icons/cast';
	import Maximize from '@lucide/svelte/icons/maximize';
	import Minimize from '@lucide/svelte/icons/minimize';
	import PictureInPicture2 from '@lucide/svelte/icons/picture-in-picture-2';
	import { castState } from '#lib/cast/state.svelte.js';
	import type { PlayerWindow } from '../window.svelte.js';
	import { useLayout } from './layout.svelte.js';

	let { screen, cast }: { screen: PlayerWindow; cast: boolean } = $props();
	const layout = useLayout();
</script>

{#if cast && castState.available}
	<button class="ic" aria-label="Play on" title="Play on" onclick={() => castState.request()}>
		<Cast size={22} />
	</button>
{/if}
{#if screen.canPip}
	<button
		class="ic"
		aria-label="Picture in picture"
		title="Picture in picture"
		aria-pressed={screen.pip}
		onclick={screen.togglePip}
	>
		<PictureInPicture2 size={22} />
	</button>
{/if}
{#if layout.phone && screen.canFullscreen}
	{const label = $derived(screen.fullscreen ? 'Exit full screen' : 'Full screen')}
	<button class="ic" aria-label={label} title={label} onclick={screen.toggleFullscreen}>
		{#if screen.fullscreen}<Minimize size={22} />{:else}<Maximize size={22} />{/if}
	</button>
{/if}
