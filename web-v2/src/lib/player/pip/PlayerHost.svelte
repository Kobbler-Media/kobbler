<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { playerHost as host } from './host.svelte.js';

	/** Where the player lives, on its own page and in the small window over the others. Mount it once,
	 *  only while someone is signed in: it stops with it. */
	onDestroy(() => host.end());

	async function comeBack() {
		if (!host.place) return;
		await goto(host.place);
		// The page did not open, and nobody can see what is playing.
		if (host.away) host.end();
	}
</script>

{#if host.held}
	{const held = $derived(host.held)}
	{#key held.mount}
		<held.Player
			req={held.req}
			meta={held.meta}
			backHref={held.backHref}
			backLabel={held.backLabel}
			away={host.away}
			onadded={(id) => host.added(id)}
			onclosed={() => host.end()}
			onreturn={() => void comeBack()}
		/>
	{/key}
{/if}
