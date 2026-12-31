<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { StreamOption } from '#lib/api/stream.js';
	import { useLayout } from '../ui/layout.svelte.js';
	import SidePanel from '../ui/SidePanel.svelte';
	import type { StreamRow } from './describe.js';
	import { Marks } from './marks.svelte.js';
	import type { StreamSource } from './source.svelte.js';
	import StreamList from './StreamList.svelte';
	import { optionKey } from './walk.js';

	/** Every copy of the title there is, to play another or say which ones are no good. */
	let {
		stream,
		onpick,
		onmarked,
		onclose
	}: {
		stream: StreamSource;
		onpick: (option: StreamOption) => void;
		onmarked: (options: StreamOption[]) => void;
		onclose: () => void;
	} = $props();

	const layout = useLayout();
	const marks = new Marks((options) => onmarked(options));
	onDestroy(() => marks.close());
	const playing = $derived(stream.option && optionKey(stream.option));

	function choose(row: StreamRow) {
		if (row.state === 'playing') return onclose();
		onpick(row.option);
	}
</script>

{#snippet note()}
	{#if marks.size}
		<p class="note" role="status">
			Takes effect when you close this.{playing && marks.has(playing)
				? ' The next ready stream then takes over.'
				: ''}
		</p>
	{/if}
{/snippet}

<SidePanel label="Choose another stream" size="wide" low {onclose} foot={note}>
	<StreamList {stream} {marks} summary={!layout.phone} onchoose={choose} />
</SidePanel>

<style>
	.note {
		margin: 4px 12px 6px;
		color: var(--text-lo);
		font-size: 13.5px;
	}
</style>
