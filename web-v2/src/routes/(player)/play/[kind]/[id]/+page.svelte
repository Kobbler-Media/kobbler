<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { shownName } from '#lib/livetv/mark.js';
	import { link, route } from '#lib/shell/link.js';
	import { playerHost } from '#lib/player/pip/host.svelte.js';
	import type { PlayRequest } from '#lib/player/request.js';

	let { data } = $props();

	function back(req: PlayRequest): { href: string; label: string } {
		const discover = req.debrid?.discover;
		if (discover) {
			const mediaType = req.kind === 'episode' ? 'tv' : 'movie';
			return {
				href: route('/discover/[mediaType]/[provider]/[providerId]', {
					mediaType,
					provider: discover,
					providerId: req.id
				}),
				label: 'Back'
			};
		}
		switch (req.kind) {
			case 'movie':
			case 'extra':
				return { href: route('/movies/[id]', { id: req.id }), label: 'Back to the movie' };
			case 'episode':
				return { href: route('/tv/episodes/[id]', { id: req.id }), label: 'Back to the episode' };
			case 'channel':
				return req.source === 'iptv'
					? { href: route('/livetv/iptv/[id]', { id: req.id }), label: 'Back to the channel' }
					: { href: link('/livetv'), label: 'Back to Live TV' };
			case 'recording':
				return { href: link('/livetv'), label: 'Back to Live TV' };
			default:
				return { href: link('/'), label: 'Back' };
		}
	}

	const to = $derived(back(data.req));
	const title = $derived(
		data.live
			? `${shownName(data.live.channel.channel)} · Live TV`
			: data.meta?.subtitle
				? `${data.meta.title} · ${data.meta.subtitle}`
				: (data.meta?.title ?? 'Playing')
	);
	const key = $derived(
		`${data.req.kind}/${data.req.id}/${data.req.from}/${data.req.fileId}/${data.req.extra?.playlist}/${data.req.catchup}/${data.req.streamId}/${data.req.debrid?.discover}/${!!data.req.debrid}`
	);

	$effect.pre(() => {
		const { req, meta, Player } = data;
		const fresh = new URL(location.href).searchParams.has('from');
		const showing = meta && {
			key,
			fresh,
			req,
			meta,
			Player,
			backHref: to.href,
			backLabel: to.label
		};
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
