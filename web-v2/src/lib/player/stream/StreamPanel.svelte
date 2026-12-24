<script lang="ts">
	import Flag from '@lucide/svelte/icons/flag';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { errorText } from '@koblibs/ui';
	import { onDestroy, untrack } from 'svelte';
	import type { StreamOption } from '#lib/api/stream.js';
	import { useLayout } from '../ui/layout.svelte.js';
	import SidePanel from '../ui/SidePanel.svelte';
	import { groupStreams, type StreamRow } from './describe.js';
	import { Marks } from './marks.svelte.js';
	import type { StreamSource } from './source.svelte.js';
	import { optionKey } from './walk.js';
	import StreamLine from './StreamLine.svelte';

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

	const listed = untrack(() => stream.list());
	const playing = $derived(stream.option && optionKey(stream.option));
	const groups = $derived(groupStreams(stream.options, playing));
	const ready = $derived(
		groups.flatMap((g) => g.rows).filter((r) => r.state === 'ready' || r.state === 'playing').length
	);
	const provider = $derived(stream.option?.debrid_provider);
	const STATE = { playing: 'Playing', ready: 'Ready', waiting: 'Not ready', failed: 'Failed' };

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

{#snippet mark(r: StreamRow, bad: boolean)}
	<button
		class={['flag', { bad }]}
		aria-label={bad ? `Undo marking ${r.name}` : `Mark ${r.name} as bad`}
		title={bad ? 'Undo' : 'Mark as bad'}
		onclick={() => marks.toggle(r.option)}
	>
		{#if bad}<Undo2 size={20} /> Undo{:else}<Flag size={20} />{/if}
	</button>
{/snippet}

<SidePanel label="Switch stream" size="wide" low {onclose} foot={note}>
	{#await listed}
		<p class="note" role="status">Looking for streams</p>
	{:then}
		{#if !layout.phone && stream.options.length}
			<p class="note">
				{[`${stream.options.length} streams`, `${ready} ready`, provider]
					.filter(Boolean)
					.join(', ')}
			</p>
		{/if}
		{#each groups as g (g.label)}
			<h3>{g.label}</h3>
			{#each g.rows as r (r.key)}
				{const bad = $derived(marks.has(r.key))}
				<StreamLine
					quality={r.quality}
					name={r.name}
					file={r.file}
					facts={r.facts}
					size={r.size}
					source={r.source}
					state={r.state}
					label={bad ? 'Marked bad' : STATE[r.state]}
					{bad}
					onclick={() => choose(r)}
				>
					{#snippet flag()}{@render mark(r, bad)}{/snippet}
				</StreamLine>
			{/each}
		{:else}
			<p class="note">No other streams were found for this title.</p>
		{/each}
	{:catch e}
		<p class="note" role="alert">{errorText(e, 'Could not look for streams.')}</p>
	{/await}
</SidePanel>

<style>
	h3 {
		margin: 10px 12px 4px;
		color: var(--text-md);
		font: 600 14px var(--font);
	}
	.note {
		margin: 4px 12px 6px;
		color: var(--text-lo);
		font-size: 13.5px;
	}
	.flag {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-width: 48px;
		min-height: 48px;
		padding: 0 10px;
		border-radius: 12px;
		color: var(--text-lo);
		font-weight: 600;
	}
	.flag:hover {
		background: rgb(255 255 255 / 0.1);
	}
	.flag.bad {
		color: var(--text-hi);
	}
</style>
