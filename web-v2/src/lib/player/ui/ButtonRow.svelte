<script lang="ts">
	import Maximize from '@lucide/svelte/icons/maximize';
	import Minimize from '@lucide/svelte/icons/minimize';
	import Volume1 from '@lucide/svelte/icons/volume-1';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import { tick, type Snippet } from 'svelte';
	import { prefs } from '../prefs.svelte.js';
	import type { RowButton } from './buttons.js';
	import { refit, UNMEASURED } from './fit.js';
	import { useLayout } from './layout.svelte.js';

	/** Buttons with words while they all fit, icons for every one of them when they do not. */
	let {
		start,
		pills,
		step,
		icons,
		open,
		fullscreen
	}: {
		/** Play, and what goes with it. */
		start: Snippet;
		pills: RowButton[];
		/** Channel up and down. */
		step?: Snippet;
		icons: RowButton[];
		/** The menu that is open. */
		open: string | null;
		fullscreen: { on: boolean; toggle: () => void } | null;
	} = $props();

	const layout = useLayout();
	let row = $state<HTMLElement>();
	let lead = $state<HTMLElement>();
	let fit = $state.raw(UNMEASURED);
	/** Held upright there is no room for words beside anything. */
	const words = $derived(fit.words && !layout.upright);
	const wording = $derived(pills.map((b) => b.label + (b.logo ?? '')).join('|') + icons.length);

	const measure = () => {
		if (row) fit = refit(fit, row.clientWidth, row.scrollWidth);
	};
	$effect(() => {
		void wording;
		void layout.phone;
		fit = UNMEASURED;
		void tick().then(measure);
	});
	$effect(() => {
		if (!row || !lead) return;
		const seen = new ResizeObserver(measure);
		seen.observe(row);
		seen.observe(lead);
		return () => seen.disconnect();
	});

	const quiet = $derived(prefs.muted || prefs.volume === 0);
	const Speaker = $derived(quiet ? VolumeX : prefs.volume < 0.5 ? Volume1 : Volume2);
	const mute = $derived<RowButton>({
		id: 'mute',
		label: quiet ? 'Unmute' : 'Mute',
		icon: Speaker,
		onclick: () => (prefs.muted = !prefs.muted)
	});
	const full = $derived<RowButton | null>(
		fullscreen && {
			id: 'full',
			label: fullscreen.on ? 'Exit full screen' : 'Full screen',
			icon: fullscreen.on ? Minimize : Maximize,
			onclick: fullscreen.toggle
		}
	);
</script>

{#snippet glyph(b: RowButton)}
	{#if b.icon === 'record'}<i class="dot"></i>{:else}<b.icon size={20} />{/if}
{/snippet}

{#snippet worded(b: RowButton)}
	<button
		class={['worded', { pressed: open === b.id }]}
		data-menu={b.id}
		aria-label={b.label}
		aria-expanded={b.menu ? open === b.id : undefined}
		title={b.logo ? b.label : undefined}
		disabled={b.disabled}
		onclick={b.onclick}
	>
		{@render glyph(b)}
		{#if b.logo}<img src={b.logo} alt="" />{:else}{b.short ?? b.label}{/if}
	</button>
{/snippet}

{#snippet round(b: RowButton)}
	<button
		class={['round', { pressed: open === b.id }]}
		data-menu={b.id}
		aria-label={b.label}
		aria-expanded={b.menu ? open === b.id : undefined}
		title={b.label}
		disabled={b.disabled}
		onclick={b.onclick}
	>
		{@render glyph(b)}
	</button>
{/snippet}

<!-- Opens to its word when it is pointed at or focused. -->
{#snippet opening(b: RowButton)}
	<button
		class={['grow', { pressed: open === b.id }]}
		data-menu={b.id}
		aria-label={b.label}
		aria-expanded={b.menu ? open === b.id : undefined}
		disabled={b.disabled}
		onclick={b.onclick}
	>
		<span class="glyph">{@render glyph(b)}</span>
		<span class="word">
			{#if b.logo}Back to <img src={b.logo} alt="" />{:else}{b.label}{/if}
		</span>
	</button>
{/snippet}

<div
	class={['row', { phone: layout.phone, upright: layout.upright }]}
	bind:this={row}
	data-words={words}
>
	<div class="lead" bind:this={lead}>{@render start()}</div>
	<span class="gap"></span>
	{#if layout.phone}
		<div class="group">
			{#each pills as b (b.id)}{#if words}{@render worded(b)}{:else}{@render round(b)}{/if}{/each}
			{#each icons as b (b.id)}{@render round(b)}{/each}
		</div>
	{:else}
		<div class={['group', { tight: !words }]}>
			{#each pills as b (b.id)}{#if words}{@render worded(b)}{:else}{@render opening(b)}{/if}{/each}
			{@render step?.()}
			{#each icons as b (b.id)}{#if words}{@render round(b)}{:else}{@render opening(b)}{/if}{/each}
			<span class="volume">
				{#if words}{@render round(mute)}{:else}{@render opening(mute)}{/if}
				<span class="slide">
					<input
						type="range"
						min="0"
						max="1"
						step="0.05"
						aria-label="Volume"
						value={prefs.muted ? 0 : prefs.volume}
						oninput={(e) => prefs.setVolume(Number(e.currentTarget.value))}
					/>
				</span>
			</span>
			{#if full}{#if words}{@render round(full)}{:else}{@render opening(full)}{/if}{/if}
		</div>
	{/if}
</div>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.lead,
	.group {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
	}
	.group.tight {
		gap: 0;
	}
	.gap {
		flex: 1;
	}
	button {
		display: inline-flex;
		flex: none;
		align-items: center;
		min-height: 44px;
		border-radius: var(--pill);
		font-weight: 600;
		white-space: nowrap;
	}
	button:disabled {
		opacity: 0.5;
	}
	.worded {
		gap: 9px;
		padding: 0 16px;
		background: rgb(255 255 255 / 0.14);
	}
	.worded:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.22);
	}
	.round {
		justify-content: center;
		width: 44px;
	}
	.round:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.14);
	}
	.grow {
		width: 46px;
		overflow: hidden;
		transition: width 0.14s ease-out;
	}
	.glyph {
		display: grid;
		flex: none;
		place-items: center;
		width: 46px;
		height: 44px;
	}
	.word {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		opacity: 0;
		transition: opacity 0.1s;
	}
	/* Every open button is the same width, so moving one along only ever changes two of them. */
	.grow:is(:hover, :focus-visible) {
		width: 204px;
		background: rgb(255 255 255 / 0.14);
	}
	.grow:is(:hover, :focus-visible) .word {
		opacity: 1;
	}
	button.pressed,
	button.pressed:hover:not(:disabled) {
		background: var(--text-hi);
		color: #1b1812;
	}
	img {
		max-width: 58px;
		height: 19px;
		object-fit: contain;
	}
	.dot {
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background: var(--err);
	}
	.volume {
		position: relative;
		display: inline-flex;
	}
	.slide {
		position: absolute;
		bottom: 100%;
		left: 50%;
		z-index: 5;
		display: none;
		place-items: center;
		width: 44px;
		height: 132px;
		transform: translateX(-50%);
		border-radius: 22px;
		background: var(--elev1);
	}
	.tight .slide {
		left: 23px;
	}
	.volume:is(:hover, :focus-within) .slide {
		display: grid;
	}
	input {
		width: 18px;
		height: 104px;
		margin: 0;
		accent-color: var(--action);
		writing-mode: vertical-lr;
		direction: rtl;
	}
	.phone button {
		min-height: 48px;
	}
	.phone .worded {
		padding: 0 13px;
		font-size: 14px;
	}
	.phone .round {
		width: 48px;
		background: rgb(255 255 255 / 0.14);
	}
	.phone .round.pressed {
		background: var(--text-hi);
	}
	.upright {
		flex-wrap: wrap;
		row-gap: 10px;
	}
	.upright .gap {
		display: none;
	}
	.upright .lead {
		width: 100%;
	}
	.upright .group {
		flex: 1;
		justify-content: space-between;
	}
	@media (prefers-reduced-motion: reduce) {
		.grow,
		.word {
			transition: none;
		}
	}
</style>
