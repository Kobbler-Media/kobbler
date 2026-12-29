<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { loadPlay } from '../meta.js';
	import { requestAt } from '../request.js';
	import Screen from '../ui/Screen.svelte';
	import { playerHost as host } from './host.svelte.js';
	import { showingOf } from './showing.js';

	/** Where the player lives, on its own page and in the small window over the others. Mount it once,
	 *  only while someone is signed in: it stops with it. */
	onDestroy(() => host.end());

	async function comeBack() {
		if (!host.place) return;
		await goto(host.place);
		// The page did not open, and nobody can see what is playing.
		if (host.away) host.end();
	}

	/** The next episode, without leaving the page that is open. */
	async function follow(href: string) {
		const { held } = host;
		const req = requestAt(href);
		if (!held || !req) return;
		const play = await loadPlay(req).catch(() => null);
		if (host.held?.mount !== held.mount || !host.away) return;
		if (play) host.follow(showingOf(play, held.Player, false));
		else host.end();
	}
</script>

{#if host.held}
	{const held = $derived(host.held)}
	<Screen video={held.video} away={host.away} />
	{#key held.mount}
		<held.Player
			req={held.req}
			meta={held.meta}
			video={held.video}
			backHref={held.backHref}
			backLabel={held.backLabel}
			away={host.away}
			onadded={(id) => host.added(id)}
			onclosed={() => host.end()}
			onreturn={() => void comeBack()}
			onnext={(href) => void follow(href)}
		/>
	{/key}
{/if}
