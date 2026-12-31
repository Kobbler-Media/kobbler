<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { onDestroy, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
	import type { PlayRequest } from '../request.js';
	import { chosenStream } from './chosen.js';
	import { streamSource } from './create.js';
	import type { StreamRow } from './describe.js';
	import { Marks } from './marks.svelte.js';
	import type { StreamSource } from './source.svelte.js';
	import StreamList from './StreamList.svelte';
	import { targetFor } from './target.js';

	/** The streams of a title that is not playing yet. Picking one opens the player on it. */
	let {
		req,
		href,
		title,
		source,
		onclose
	}: {
		req: PlayRequest;
		href: string;
		title: DiscoverTitle | null;
		source: StreamSource | null;
		onclose: () => void;
	} = $props();

	const phone = new MediaQuery('(max-width: 700px)');
	const stream = untrack(() => source ?? streamSource(targetFor(req, title)));
	const marks = new Marks((options) => {
		stream
			.mark(options)
			.then(() =>
				toasts.show(`${options.length === 1 ? '1 stream' : `${options.length} streams`} marked bad`)
			)
			.catch((e) => toasts.error('Could not report that stream', e));
	});
	onDestroy(() => marks.close());

	async function play(row: StreamRow) {
		stream.pick(row.option);
		chosenStream.set(req, stream);
		try {
			await goto(href);
		} finally {
			chosenStream.clear();
		}
	}
</script>

{#snippet waiting()}
	<p role="status">Marked streams are reported when you close this.</p>
{/snippet}

<Modal
	title="Choose a stream"
	sheet
	width="820px"
	onClose={onclose}
	footer={marks.size ? waiting : undefined}
>
	<div class={['streams', { phone: phone.current }]}>
		<StreamList {stream} {marks} summary onchoose={(row) => void play(row)} />
	</div>
</Modal>

<style>
	.streams {
		--ready: var(--ok);
		margin: 8px -8px;
	}
	p {
		margin-right: auto;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
</style>
