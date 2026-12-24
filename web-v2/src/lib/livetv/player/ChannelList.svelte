<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { link } from '#lib/shell/link.js';
	import { useLayout } from '#lib/player/ui/layout.svelte.js';
	import SidePanel from '#lib/player/ui/SidePanel.svelte';
	import ChannelRow from './ChannelRow.svelte';
	import type { LiveGuide } from './liveGuide.svelte.js';
	import { rowAt, type LiveRow } from './liveRows.js';
	import LiveStage from './LiveStage.svelte';

	let {
		guide,
		current,
		last,
		now,
		tab = $bindable(),
		recordingHere,
		canRecord,
		onpick,
		onrecord,
		onclose
	}: {
		guide: LiveGuide;
		current: string;
		last: LiveRow | null;
		now: number;
		tab: 'channels' | 'favs';
		/** The channel playing is being recorded. */
		recordingHere: boolean;
		canRecord: boolean;
		onpick: (row: LiveRow) => void;
		onrecord: (row: LiveRow) => void;
		onclose: () => void;
	} = $props();

	const layout = useLayout();
	let focused = $state<string | null>(null);
	const rows = $derived(guide.rows.map((r) => rowAt(r, now)));
	const favs = $derived(guide.favs(now));
	const lastRow = $derived(last && { ...rowAt(last, now), key: 'last' });
	const shown = $derived(tab === 'channels' ? rows : lastRow ? [lastRow, ...favs] : favs);
	const picked = $derived(
		shown.find((r) => r.key === focused) ?? shown.find((r) => r.id === current) ?? shown[0]
	);
	const isCurrent = (r: LiveRow) => r.on && r.id === current;
	const full = $derived(link('/livetv', guide.source === 'iptv' ? { source: 'iptv' } : undefined));
	const inUse = $derived(
		guide.tuners && `${guide.tuners.in_use} of ${guide.tuners.total} tuners in use`
	);

	function pick(r: LiveRow) {
		focused = r.key;
		// Something later cannot be watched yet; the details beside the list offer to record it.
		if (r.on) onpick(r);
	}
	function show(t: typeof tab) {
		tab = t;
		focused = null;
	}
	// The same line of buttons and rows takes the focus again when the tab changes.
	const refocus = (el: HTMLElement) => {
		const first =
			el.querySelector<HTMLElement>('[data-now]') ?? el.querySelector<HTMLElement>('[data-row]');
		first?.focus({ preventScroll: true });
		first?.scrollIntoView({ block: 'center' });
	};
</script>

{#snippet head()}
	<button data-tab aria-pressed={tab === 'channels'} onclick={() => show('channels')}>
		{guide.source === 'iptv' && !layout.phone ? 'Your channels' : 'Channels'}
	</button>
	<button data-tab aria-pressed={tab === 'favs'} onclick={() => show('favs')}>
		<span class="star"><Star size={15} fill="currentColor" /></span>Favs
	</button>
	<span class="gap"></span>
	{#if !layout.phone}<a class="link" href={full}>Full guide</a>{/if}
{/snippet}
{#snippet under()}
	<div class="use">
		<span>{inUse ?? ''}</span>
		{#if layout.phone}<a class="link" href={full}>Full guide</a>{/if}
	</div>
{/snippet}
{#snippet beside()}
	{#if picked}
		<LiveStage
			row={picked}
			{now}
			current={isCurrent(picked)}
			recording={isCurrent(picked) ? recordingHere : !!picked.show?.recording}
			{canRecord}
			onwatch={() => onpick(picked)}
			onrecord={() => onrecord(picked)}
		/>
	{/if}
{/snippet}
{#snippet line(r: LiveRow, fav: boolean)}
	<ChannelRow
		row={r}
		{now}
		current={isCurrent(r)}
		{fav}
		picked={r === picked}
		onclick={() => pick(r)}
		onfocus={() => (focused = r.key)}
	/>
{/snippet}

<SidePanel label="Channels" {head} {under} {beside} {onclose}>
	{#key tab}
		<div {@attach refocus}>
			{#if tab === 'channels'}
				{#each rows as r (r.key)}{@render line(r, false)}{/each}
			{:else}
				{#if lastRow}
					<h3>Last channel</h3>
					{@render line(lastRow, true)}
				{/if}
				<h3>Your shows</h3>
				{#each favs as r (r.key)}
					{@render line(r, true)}
				{:else}
					<p>Follow a show and it turns up here when it is on.</p>
				{/each}
			{/if}
		</div>
	{/key}
</SidePanel>

<style>
	.gap {
		flex: 1;
	}
	.star {
		display: grid;
		color: var(--action);
	}
	.use {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex: none;
		margin-left: 4px;
		color: var(--text-md);
		font-size: 14px;
		white-space: nowrap;
	}
	h3 {
		margin: 14px 4px 8px;
		color: var(--text-md);
		font: 600 13.5px var(--font);
	}
	p {
		margin: 4px;
		color: var(--text-md);
	}
</style>
