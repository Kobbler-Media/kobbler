<script lang="ts" module>
	// Pages mount the dock too until the shell does; one instance renders at a
	// time. On navigation the next page's dock mounts before the previous
	// page's is destroyed, so a live instance takes over when the owner leaves.
	const dock = $state<{ owner: symbol | null }>({ owner: null });
</script>

<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { bookCast } from '#lib/cast/bookCast.js';
	import { castState } from '#lib/cast/state.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { audio } from '#lib/state/audio.svelte.js';
	import { routePath } from '#lib/shell/active.js';
	import MiniPlayer from './MiniPlayer.svelte';
	import { bindMediaSession, syncMediaSession } from './mediaSession.js';

	const REJOIN_MS = 8000;

	onMount(() => {
		if (!bookCast.waiting) return;
		void castState.init(auth.me?.cast_receiver_app_id);
		const gone = setTimeout(() => bookCast.forget(), REJOIN_MS);
		return () => clearTimeout(gone);
	});

	const me = Symbol();
	$effect(() => {
		if (dock.owner === null) dock.owner = me;
	});
	onDestroy(() => {
		if (dock.owner === me) dock.owner = null;
	});
	const owner = $derived(dock.owner === me);

	let width = $state(1440);
	// Mirrors the shell's own breakpoints so the bar clears the sidebar or the
	// phone tab bar.
	const phone = $derived(width < 700);
	const rail = $derived(width < 1100 || routePath(page.route.id).includes('['));
	const left = $derived(phone ? '0px' : rail ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)');

	$effect(() => (owner ? bindMediaSession(audio) : undefined));
	$effect(() => {
		if (!owner) return;
		void audio.playing;
		void audio.chapter?.id;
		void audio.index;
		syncMediaSession(audio);
	});
</script>

<svelte:window bind:innerWidth={width} />

{#if owner && audio.active}
	<div class="spacer" aria-hidden="true"></div>
	<div style:--mini-bottom="var(--tabs-h)">
		<MiniPlayer {left} />
	</div>
	{#if audio.expanded}
		{#await import('./NowPlaying.svelte') then { default: NowPlaying }}<NowPlaying />{/await}
	{/if}
{/if}

<style>
	.spacer {
		height: 80px;
	}
</style>
