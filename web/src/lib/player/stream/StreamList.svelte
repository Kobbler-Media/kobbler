<script lang="ts">
	import Flag from '@lucide/svelte/icons/flag';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { errorText } from '@koblibs/ui';
	import { untrack } from 'svelte';
	import { groupStreams, type StreamRow } from './describe.js';
	import type { Marks } from './marks.svelte.js';
	import type { StreamSource } from './source.svelte.js';
	import StreamLine from './StreamLine.svelte';
	import StreamsLoading from './StreamsLoading.svelte';
	import { optionKey } from './walk.js';

	/** Every copy of a title there is, in groups. */
	let {
		stream,
		marks,
		summary,
		onchoose
	}: {
		stream: StreamSource;
		marks: Marks;
		/** Say how many there are. */
		summary: boolean;
		onchoose: (row: StreamRow) => void;
	} = $props();

	const listed = untrack(() => stream.list());
	const playing = $derived(stream.option && optionKey(stream.option));
	const groups = $derived(groupStreams(stream.options, playing));
	const rows = $derived(groups.flatMap((g) => g.rows));
	const ready = $derived(rows.filter((r) => r.state === 'ready' || r.state === 'playing').length);
	const provider = $derived(stream.option?.debrid_provider);
	const STATE = { playing: 'Playing', ready: '', waiting: 'Needs downloading', failed: 'Failed' };
</script>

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

{#await listed}
	<StreamsLoading />
{:then}
	{#if summary && rows.length}
		<p class="note">
			{[`${rows.length} streams`, `${ready} ready`, provider].filter(Boolean).join(', ')}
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
				hdr={r.hdr}
				specs={r.specs}
				facts={r.languages}
				seeders={r.seeders}
				size={r.size}
				source={r.source}
				state={r.state}
				label={bad ? 'Marked bad' : STATE[r.state]}
				{bad}
				onclick={() => onchoose(r)}
			>
				{#snippet flag()}{@render mark(r, bad)}{/snippet}
			</StreamLine>
		{/each}
	{:else}
		<p class="note">
			{(!stream.option && stream.noneFound) || 'No other streams were found for this title.'}
		</p>
	{/each}
{:catch e}
	<p class="note" role="alert">{errorText(e, 'Could not look for streams.')}</p>
{/await}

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
		background: color-mix(in srgb, currentColor 10%, transparent);
	}
	.flag.bad {
		color: var(--text-hi);
	}
</style>
