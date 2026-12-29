<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { STARS, ratingTone } from '#lib/media/rating.js';

	let {
		community,
		scale,
		count,
		mine,
		onrate,
		inline = false
	}: {
		community?: number | null;
		scale: number;
		count?: number | null;
		mine?: number | null;
		onrate?: (stars: number | null) => void;
		inline?: boolean;
	} = $props();

	const tone = $derived(ratingTone(community, scale));
	let open = $state(false);
	let hover = $state(0);
	let root = $state<HTMLElement>();
	const shown = $derived(hover || mine || 0);
	const label = $derived(
		[
			community != null
				? `Rated ${community.toFixed(1)} out of ${scale}${count ? ` by ${count.toLocaleString()} people` : ''}`
				: null,
			mine ? `you gave it ${mine} of ${STARS}` : null
		]
			.filter(Boolean)
			.join(', ')
	);
</script>

<svelte:window
	onpointerdown={(e) => {
		if (open && !root?.contains(e.target as Node)) open = false;
	}}
	onkeydown={(e) => {
		if (open && e.key === 'Escape') open = false;
	}}
/>

{#if community != null || onrate}
	<div class={['rating', { inline }]} bind:this={root}>
		{#snippet score()}
			<Star size={16} class="star {tone ?? ''}" /><span class="score">{community?.toFixed(1)}</span>
		{/snippet}
		{#snippet face()}
			{#if community != null}{@render score()}{:else}<Star size={16} class="star" /><span
					class="score muted"
				>
					Rate it
				</span>{/if}
			{#if mine}<span class="mine-dot" aria-hidden="true"></span>{/if}
		{/snippet}
		{#if inline}
			{#if community != null}<span class="chip" aria-label={label}>{@render score()}</span>{/if}
			{#if onrate}
				{#if community != null}<span aria-hidden="true">·</span>{/if}
				<button
					class={['yours', { rated: !!mine }]}
					aria-label={mine ? `You gave it ${mine} of ${STARS}. Change it` : 'Rate it'}
					aria-expanded={open}
					onclick={() => (open = !open)}
				>
					{#if mine}You gave it {mine}<Star size={14} />{:else}<Star size={14} />Rate it{/if}
				</button>
			{/if}
		{:else if onrate}
			<button
				class="chip"
				aria-label="{label || 'Not rated yet'}. Rate it"
				aria-expanded={open}
				onclick={() => (open = !open)}
			>
				{@render face()}
			</button>
		{:else}
			<span class="chip" aria-label={label}>{@render face()}</span>
		{/if}
		{#if open && onrate}
			<div
				class="pick"
				role="radiogroup"
				tabindex="-1"
				aria-label="Your rating"
				onpointerleave={() => (hover = 0)}
			>
				{#each Array.from({ length: STARS }, (_, i) => i + 1) as n (n)}
					<button
						role="radio"
						aria-checked={mine === n}
						aria-label="{n} star{n > 1 ? 's' : ''}"
						class={{ on: n <= shown }}
						onpointerenter={() => (hover = n)}
						onclick={() => {
							onrate(mine === n ? null : n);
							open = false;
						}}
					>
						<Star size={24} />
					</button>
				{/each}
				{#if mine}<button
						class="clear"
						onclick={() => {
							onrate(null);
							open = false;
						}}
					>
						Clear
					</button>{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.rating {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.chip {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 12px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--text-hi) 8%, transparent);
		color: var(--text-hi);
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	button.chip:hover {
		background: color-mix(in srgb, var(--text-hi) 14%, transparent);
	}
	.inline .chip :global(.star) {
		width: 1em;
		height: 1em;
		vertical-align: -0.125em;
		margin-right: 0.25em;
	}
	/* Drawn small; the ::after pads the target out to --hit. */
	button.chip::after {
		content: '';
		position: absolute;
		inset: calc((var(--hit) - 100%) / -2) 0;
	}
	.chip :global(.star) {
		color: var(--text-lo);
		fill: currentColor;
	}
	.chip :global(.star.high) {
		color: var(--ok);
	}
	.chip :global(.star.mid) {
		color: var(--warn);
	}
	.chip :global(.star.low) {
		color: var(--danger);
	}
	.score.muted {
		color: var(--text-lo);
		font-weight: 600;
	}
	.mine-dot {
		width: 6px;
		height: 6px;
		border-radius: 3px;
		background: var(--action);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	/* Inline: a quiet "★ 6.1" inside a line of facts; the picker floats so the line never reflows. */
	.rating.inline {
		display: inline;
		position: relative;
	}
	.inline .chip {
		display: inline;
		height: auto;
		padding: 0;
		background: none;
		font-size: inherit;
		gap: 4px;
	}
	.yours {
		position: relative;
		font-size: inherit;
		line-height: inherit;
		color: var(--text-md);
	}
	.yours :global(svg) {
		display: inline;
		width: 0.95em;
		height: 0.95em;
		margin-inline: 0.15em 0.25em;
		vertical-align: -0.1em;
	}
	.yours::after {
		content: '';
		position: absolute;
		inset: -12px -4px;
	}
	.yours.rated {
		color: var(--text-hi);
	}
	.yours.rated :global(svg) {
		color: var(--action);
		fill: currentColor;
	}
	.yours:hover {
		text-decoration: underline;
	}
	.inline .pick {
		position: absolute;
		top: calc(100% + 8px);
		left: -8px;
		z-index: var(--z-menu);
		padding: 4px 8px;
		border-radius: var(--pill);
		background: var(--bg);
		border: 1px solid var(--line);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
		text-shadow: none;
	}
	.pick button {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		color: var(--text-xlo);
	}
	.pick button.on {
		color: var(--action);
	}
	.pick button.on :global(svg) {
		fill: currentColor;
	}
	.pick .clear {
		width: auto;
		padding: 0 12px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
</style>
