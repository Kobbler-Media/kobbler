<script lang="ts">
	import type { Fav } from './favs.js';
	import { airState, clock, dayLabel } from './guide.js';
	import { tintVars } from './tint.js';

	let {
		fav,
		now,
		picked = false,
		...rest
	}: {
		fav: Fav;
		now: number;
		picked?: boolean;
		onclick: () => void;
		[data: `data-${string}`]: unknown;
	} = $props();

	const p = $derived(fav.programme);
	const live = $derived(airState(p, now) === 'live');
	const day = $derived(dayLabel(p.start, now));
	let failed = $state<string | null>(null);
</script>

<button
	class={['fav', { picked }]}
	style={tintVars(p.tint)}
	tabindex="-1"
	title={fav.reason ?? undefined}
	{...rest}
>
	{#if p.image && failed !== p.image}
		<img src={p.image} alt="" loading="lazy" decoding="async" onerror={() => (failed = p.image)} />
	{/if}
	<span class="tx">
		<b>{fav.title}</b>
		<small>
			{#if live}<span class="now">On now</span>{:else}{day === 'Today' ? '' : `${day} `}{clock(
					p.start
				)}{/if}, {fav.channel.name}
		</small>
	</span>
</button>

<style>
	.fav {
		position: relative;
		flex: none;
		display: flex;
		align-items: center;
		width: 272px;
		height: 100%;
		border-radius: 10px;
		overflow: clip;
		background: hsl(var(--h) var(--s) var(--tint-card));
		text-align: left;
	}
	.fav:focus-visible {
		outline-offset: -3px;
	}
	.picked::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 3px solid var(--text-hi);
		border-radius: inherit;
	}
	img {
		flex: none;
		height: 100%;
		aspect-ratio: 4 / 3;
		object-fit: cover;
	}
	.tx {
		min-width: 0;
		padding: 0 14px;
	}
	b,
	small {
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	b {
		font-size: 14.5px;
		font-weight: 600;
	}
	small {
		color: var(--on-tint);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.now {
		color: var(--on-tint-live);
		font-weight: 600;
	}
	@media (max-width: 699px) {
		.fav {
			width: 246px;
			border-radius: 12px;
		}
	}
</style>
