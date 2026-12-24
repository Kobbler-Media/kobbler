<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { follows } from '../follows.svelte.js';
	import { clock, dayLabel, duration, timeRange } from '../guide.js';
	import ChannelMark from '../ChannelMark.svelte';
	import { nextLine, type LiveRow } from './liveRows.js';

	/** The focused line of the list, in full, while the channel plays on behind it. */
	let {
		row,
		now,
		current,
		recording,
		canRecord,
		onwatch,
		onrecord
	}: {
		row: LiveRow;
		now: number;
		current: boolean;
		recording: boolean;
		canRecord: boolean;
		onwatch: () => void;
		onrecord: () => void;
	} = $props();
	const show = $derived(row.show);
	const when = $derived.by(() => {
		if (!show) return current ? 'Watching' : '';
		if (!row.on)
			return show.start - now < 6 * 3_600_000
				? `Starts in ${duration(show.start - now)}`
				: `${dayLabel(show.start, now)} at ${clock(show.start)}`;
		const what = current ? 'Watching' : 'On now';
		return show.end > now ? `${what}, ${duration(show.end - now)} left` : what;
	});
	const facts = $derived(
		show
			? [show.end > show.start && timeRange(show.start, show.end), show.subtitle]
					.filter(Boolean)
					.join(' · ')
			: ''
	);
	const followed = $derived(!!show && follows.has(show.title));
	const record = $derived(!recording ? 'Record' : row.on ? 'Stop recording' : 'Cancel recording');
	let failed = $state<string | null>(null);
	const art = $derived(!current && show?.image !== failed ? show?.image : null);
</script>

<section aria-label="Selected channel">
	{#if art}<img class="art" src={art} alt="" onerror={() => (failed = art)} />{/if}
	<div class="who"><ChannelMark channel={row.channel} /><span>{when}</span></div>
	<h2>{show?.title ?? 'No listings'}</h2>
	{#if facts}<p class="facts">{facts}</p>{/if}
	{#if show?.synopsis}<p class="about">{show.synopsis}</p>{/if}
	{#if row.on && row.next}<p class="about">{nextLine(row.next)}</p>{/if}
	<div class="acts">
		{#if row.on && !current}<button class="go" onclick={onwatch}>Watch</button>{/if}
		{#if canRecord && (row.recordable || current || recording)}
			<button onclick={onrecord}><i></i>{record}</button>
		{/if}
		{#if show}
			<button onclick={() => void follows.toggle(show.title, 'title')} aria-pressed={followed}>
				{#if followed}<Star size={16} fill="currentColor" />{/if}{followed ? 'Following' : 'Follow'}
			</button>
		{/if}
	</div>
</section>

<style>
	.art {
		display: block;
		width: 232px;
		aspect-ratio: 16 / 9;
		margin-bottom: 12px;
		border-radius: 10px;
		object-fit: cover;
	}
	.who {
		--mark-w: 84px;
		--mark-h: 26px;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 26px;
		color: var(--text-md);
		font-weight: 500;
	}
	h2 {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		margin: 4px 0 2px;
		padding-bottom: 2px;
		font: 700 clamp(24px, 2.6vw, 36px) / 1.1 var(--font-display);
		text-wrap: balance;
	}
	p {
		color: var(--text-md);
		font-weight: 500;
	}
	.about {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		margin-top: 6px;
		font-weight: 400;
	}
	.acts {
		display: flex;
		gap: 8px;
		margin-top: 12px;
	}
	button {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		min-height: 44px;
		padding: 0 18px;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		font-weight: 600;
		white-space: nowrap;
	}
	button:hover {
		background: rgb(255 255 255 / 0.22);
	}
	.go,
	.go:hover {
		background: var(--action);
		color: var(--on-action);
	}
	button :global(svg) {
		color: var(--action);
	}
	i {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--err);
	}
	:global(.phone) .art,
	:global(.phone) p {
		display: none;
	}
	:global(.phone) .who {
		--mark-h: 16px;
		gap: 8px;
		min-height: 18px;
		font-size: 13px;
	}
	:global(.phone) h2 {
		-webkit-line-clamp: 1;
		line-clamp: 1;
		font-size: 19px;
	}
	:global(.phone) .acts {
		margin-top: 6px;
	}
	:global(.phone) button {
		min-height: 48px;
		padding: 0 14px;
		font-size: 14px;
	}
</style>
