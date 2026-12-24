<script lang="ts">
	import { toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import type { PlayerEngine } from './engine.svelte.js';
	import type { PlayMeta } from './meta.js';
	import Details from './status/Details.svelte';
	import Screen, { type ScreenAction } from './status/Screen.svelte';
	import type { StreamSource } from './stream/source.svelte.js';
	import { describeStream } from './stream/describe.js';
	import { optionKey } from './stream/walk.js';

	/** What is said while a title is on its way, and when it does not come. */
	let {
		meta,
		engine,
		stream,
		wanted,
		onstreams,
		onswitch,
		onleave
	}: {
		meta: PlayMeta;
		engine: PlayerEngine;
		stream: StreamSource | null;
		/** What to ask for when no copy plays. */
		wanted: { type: 'movie' | 'episode'; id: string } | null;
		onstreams: () => void;
		onswitch: (o: StreamSource['options'][number]) => void;
		onleave: () => void;
	} = $props();

	let details = $state(false);
	const caching = $derived(stream?.phase === 'caching' ? stream.caching : null);
	const share = $derived(caching && caching.progress > 0 ? caching.progress : null);
	const note = $derived(
		caching
			? share === null
				? 'Getting this stream ready'
				: `Getting this stream ready, ${Math.round(share * 100)}%`
			: stream && engine.phase !== 'ready'
				? (stream.note ?? 'Finding a stream')
				: engine.startNote
	);
	const other = $derived.by(() => {
		if (!stream) return null;
		const now = stream.option && optionKey(stream.option);
		return stream.options.find(
			(o) => optionKey(o) !== now && describeStream(o, now).state === 'ready'
		);
	});

	async function want() {
		if (!wanted) return;
		try {
			await (wanted.type === 'movie' ? api.wantMovie(wanted.id) : api.wantEpisode(wanted.id));
			toasts.show(`${meta.title} will download when a copy turns up`);
		} catch (e) {
			toasts.error('Could not ask for it', e);
		}
	}

	const failing = $derived<ScreenAction[]>([
		{ label: 'Try again', onclick: () => void engine.retry() },
		...(other ? [{ label: 'Try another stream', onclick: () => onswitch(other) }] : []),
		...(stream ? [{ label: 'Switch stream', onclick: onstreams }] : []),
		...(wanted && auth.canManage ? [{ label: 'Want it', onclick: () => void want() }] : []),
		{ label: 'Back', onclick: onleave },
		{ label: details ? 'Hide details' : 'Details', onclick: () => (details = !details) }
	]);
	const waiting = $derived<ScreenAction[]>(
		stream
			? [
					...(stream.options.length > 1
						? [{ label: 'Choose another stream', onclick: onstreams }]
						: []),
					{ label: 'Cancel', onclick: onleave }
				]
			: []
	);
</script>

{#if engine.error}
	<Screen
		alert
		title={stream ? "This stream won't play" : "This won't play"}
		lines={[engine.error, engine.reported ? 'Reported to the server.' : null]}
		actions={failing}
	>
		{#if details}
			<Details
				facts={[
					['file', stream?.option?.release_title ?? engine.session?.file_id],
					['session', engine.session?.session_id.slice(0, 8)],
					['method', engine.session?.method],
					['error', engine.error]
				]}
			/>
		{/if}
	</Screen>
{:else}
	<Screen
		title={meta.title}
		logo={meta.logo}
		lines={[meta.subtitle ?? meta.facts, note, caching?.note]}
		progress={share ?? 'some'}
		actions={waiting}
	/>
{/if}
