<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import type { LivetvOnNowItem } from '#lib/api/types.js';
	import { clock, minutesLabel } from './guide.js';
	import { watchChannelHref } from './links.js';

	let {
		item,
		busy = false,
		onrecord
	}: { item: LivetvOnNowItem; busy?: boolean; onrecord: (i: LivetvOnNowItem) => void } = $props();

	const g = $derived(item.guide);
	const upcoming = $derived(item.starts_in_minutes != null && item.starts_in_minutes > 0);
	const meta = $derived(
		[
			item.channel.name,
			upcoming
				? `starts ${clock(g.start_time)}`
				: item.minutes_left != null
					? `${minutesLabel(item.minutes_left)} left`
					: null
		]
			.filter(Boolean)
			.join(' · ')
	);
	const recording = $derived(!!g.recording);
</script>

<div class="card">
	<a
		class="art"
		href={watchChannelHref('tuner', item.channel.id)}
		aria-label="Watch {g.title} on {item.channel.name}"
	>
		<Art
			src={g.image_url ?? g.poster_url}
			alt=""
			ratio="16 / 9"
			seed={g.title}
			position="50% 25%"
		/>
		<span class="scrim">
			<span class="t">{g.title}</span>
			<span class="m">{meta}</span>
			{#if item.reason}<span class="why">{item.reason}</span>{/if}
		</span>
		{#if !upcoming && g.progress_pct != null}<span class="bar">
				<span style:width="{Math.max(2, g.progress_pct)}%"></span>
			</span>{/if}
	</a>
	<button
		class="rec"
		class:on={recording}
		disabled={busy || recording}
		onclick={() => onrecord(item)}
		aria-label={recording ? `${g.title} is set to record` : `Record ${g.title}`}
	>
		<span class="dot"></span>{recording ? 'Recording' : 'Record'}
	</button>
</div>

<style>
	.card {
		position: relative;
		width: var(--wide-w, clamp(260px, 19vw, 440px));
		flex: none;
		scroll-snap-align: start;
	}
	.art {
		position: relative;
		display: block;
		border-radius: 12px;
		overflow: hidden;
		transition: transform 0.2s var(--ease);
	}
	.art:hover,
	.art:focus-visible {
		transform: translateY(-2px);
	}
	.scrim {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 40px 14px 14px;
		background: linear-gradient(transparent, color-mix(in srgb, black 78%, transparent));
		color: var(--cover-text);
	}
	.t {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--fs-lg);
	}
	.m,
	.why {
		font-size: var(--fs-xs);
		opacity: 0.85;
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 4px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
	.rec {
		position: absolute;
		top: 10px;
		right: 10px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 0 12px;
		border-radius: var(--pill);
		background: color-mix(in srgb, black 55%, transparent);
		color: var(--cover-text);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.rec::after {
		content: '';
		position: absolute;
		inset: -4px;
	}
	.rec:disabled {
		cursor: default;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 2px solid var(--err);
	}
	.on .dot {
		background: var(--err);
	}
</style>
