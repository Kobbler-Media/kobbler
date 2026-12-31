<script lang="ts">
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import { Modal } from '@koblibs/ui';
	import { portal } from '#lib/ui/portal.js';

	let { trailer }: { trailer: { youtube_id: string; name: string } } = $props();

	let open = $state(false);
</script>

<button class="btn btn-ghost" onclick={() => (open = true)}>
	<Clapperboard size={18} /> Trailer
</button>

{#if open}
	<div {@attach portal}>
		<Modal title={trailer.name} width="min(1100px, 94vw)" onClose={() => (open = false)}>
			<iframe
				src="https://www.youtube-nocookie.com/embed/{encodeURIComponent(
					trailer.youtube_id
				)}?autoplay=1&rel=0"
				title={trailer.name}
				allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
				referrerpolicy="strict-origin-when-cross-origin"
			></iframe>
		</Modal>
	</div>
{/if}

<style>
	iframe {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		border: 0;
		border-radius: var(--r2);
		background: #000;
	}
</style>
