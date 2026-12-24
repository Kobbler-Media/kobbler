<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import ListRow from '#lib/player/ui/ListRow.svelte';
	import ChannelMark from '../ChannelMark.svelte';
	import { follows } from '../follows.svelte.js';
	import { progress } from '../guide.js';
	import { nextLine, rowNote, type LiveRow } from './liveRows.js';

	let {
		row,
		now,
		current,
		fav = false,
		picked = false,
		full = false,
		onclick,
		onfocus
	}: {
		row: LiveRow;
		now: number;
		current: boolean;
		/** In Favs the show comes first, and the channel is in the small print. */
		fav?: boolean;
		picked?: boolean;
		/** Also says what is on after this. */
		full?: boolean;
		onclick?: () => void;
		onfocus?: () => void;
	} = $props();
	const show = $derived(row.show);
	const note = $derived(rowNote(row, { current, fav, now }));
	const next = $derived(full && show ? nextLine(row.next) : '');
</script>

{#snippet mark()}
	<ChannelMark channel={row.channel} />
	{#if row.number !== null}<small>{row.number}</small>{/if}
{/snippet}
{#snippet title()}
	{#if show && (fav || follows.has(show.title))}
		<Star size={14} fill="currentColor" aria-label="Following" />
	{/if}
	{show?.title ?? 'No listings'}
{/snippet}
{#snippet sub()}
	{#if note.mark}<em>{note.mark}</em>{#if note.rest},{/if}{/if}
	{note.rest}
	{#if next}<span>{next}</span>{/if}
{/snippet}

<ListRow
	mark={fav ? undefined : mark}
	art={show?.image ?? null}
	{title}
	{sub}
	tint={show?.tint ?? null}
	now={current}
	{picked}
	empty={!show}
	progress={show && row.on && show.end > show.start ? progress(show, now) : null}
	{onclick}
	{onfocus}
/>

<style>
	em {
		color: var(--acc-live);
		font-style: normal;
		font-weight: 600;
	}
	span {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
