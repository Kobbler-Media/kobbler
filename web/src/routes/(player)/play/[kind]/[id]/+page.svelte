<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { shownName } from '#lib/livetv/mark.js';
	import { playerHost } from '#lib/player/pip/host.svelte.js';
	import { backTo, keyOf, showingOf } from '#lib/player/pip/showing.js';

	let { data } = $props();

	const to = $derived(backTo(data.req));
	const title = $derived(
		data.live
			? `${shownName(data.live.channel.channel)} · Live TV`
			: data.meta?.subtitle
				? `${data.meta.title} · ${data.meta.subtitle}`
				: (data.meta?.title ?? 'Playing')
	);
	const key = $derived(keyOf(data.req));

	$effect.pre(() => {
		const { req, meta, Player } = data;
		const fresh = new URL(location.href).searchParams.has('from');
		const showing = meta && showingOf({ req, meta }, Player, fresh);
		untrack(() => (showing ? playerHost.show(showing) : playerHost.end()));
	});
	onDestroy(() => playerHost.left());
</script>

<svelte:head><title>{title} · kobbler</title></svelte:head>

{#if data.live && data.LivePlayer}
	{#key key}
		<data.LivePlayer req={data.req} {...data.live} backHref={to.href} backLabel={to.label} />
	{/key}
{/if}
