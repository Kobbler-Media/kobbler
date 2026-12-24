<script lang="ts">
	import { Modal } from '@koblibs/ui';
	import { joinMeta } from '#lib/media/format.js';
	import Art from '#lib/ui/Art.svelte';
	import { bundleTitle, faceOf, isBundle, type GuideItem } from './bundle.js';
	import { airState, dayLabel, duration, progress, timeRange, type GuideChannel } from './guide.js';
	import { shownName } from './mark.js';
	import ProgrammeActions from './ProgrammeActions.svelte';
	import ShowTimes from './ShowTimes.svelte';

	let {
		item,
		channel,
		now,
		onClose,
		onchanged
	}: {
		item: GuideItem;
		channel: GuideChannel;
		now: number;
		onClose: () => void;
		onchanged: () => void;
	} = $props();

	const many = $derived(isBundle(item));
	const p = $derived(item.shows[0]);
	const last = $derived(item.shows[item.shows.length - 1]);
	const face = $derived(faceOf(item));
	const live = $derived(airState(item, now) === 'live');
	const facts = $derived(
		joinMeta(
			shownName(channel),
			dayLabel(p.start, now) === 'Today' ? null : dayLabel(p.start, now),
			timeRange(p.start, last.end),
			many
				? `${item.shows.length} short shows`
				: live
					? `${duration(p.end - now)} left`
					: duration(p.end - p.start),
			many ? null : p.subtitle
		)
	);
</script>

<Modal title={bundleTitle(item.shows)} {onClose} width="560px" sheet bottomSheet>
	<div class="programme">
		{#if face.image}
			<div class="art"><Art src={face.image} alt="" ratio="16 / 9" seed={face.title} eager /></div>
		{/if}
		<p class="facts">{facts}</p>
		{#if live && !many}
			<div class="bar" aria-label="{Math.round(progress(p, now))}% through">
				<span style:width="{progress(p, now)}%"></span>
			</div>
		{/if}
		{#if many}
			<ShowTimes shows={item.shows} {channel} {now} {onchanged} />
		{:else}
			{#if p.genres.length}<p class="muted">{p.genres.join(', ')}</p>{/if}
			{#if p.synopsis}<p class="syn">{p.synopsis}</p>{/if}
			<div class="actions"><ProgrammeActions programme={p} {channel} {now} {onchanged} /></div>
		{/if}
	</div>
</Modal>

<style>
	.programme {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding-top: 12px;
	}
	.art {
		flex: none;
		border-radius: var(--r3);
		overflow: hidden;
	}
	.facts {
		color: var(--text-md);
		font-variant-numeric: tabular-nums;
	}
	.syn {
		color: var(--text-md);
		line-height: 1.55;
	}
	.bar {
		flex: none;
		height: 4px;
		border-radius: 2px;
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding-top: 6px;
	}
	.actions > :global(.btn) {
		flex: 1 0 auto;
		padding: 0 14px;
	}
</style>
