<script lang="ts" module>
	import type { SeasonShelf } from './episodeView.js';

	export interface SeasonOption {
		id: string;
		label: string;
		/** How much of it is here. Left out where the question makes no sense. */
		shelf?: SeasonShelf;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu } from '@koblibs/ui';

	/** The season chips, which are also the list's heading. The selected one carries its menu. */
	let {
		seasons,
		value,
		onpick,
		menu
	}: {
		seasons: SeasonOption[];
		value: string;
		onpick: (id: string) => void;
		menu?: Snippet;
	} = $props();

	let open = $state(false);
	let scroller = $state<HTMLElement>();
	// Every chip saying "none" says nothing.
	const marked = $derived(seasons.some((s) => s.shelf?.have));

	$effect(() => {
		void value;
		const on = scroller?.querySelector<HTMLElement>('.on');
		if (!scroller || !on) return;
		const left = on.offsetLeft - scroller.offsetLeft;
		if (
			left < scroller.scrollLeft ||
			left + on.offsetWidth > scroller.scrollLeft + scroller.clientWidth
		)
			scroller.scrollLeft = left - (scroller.clientWidth - on.offsetWidth) / 2;
	});
</script>

<div class="seasons" role="group" aria-label="Seasons" bind:this={scroller}>
	{#each seasons as s (s.id)}
		{const on = $derived(s.id === value)}
		<div class={['chip', { on, split: on && !!menu }]}>
			<button
				class="pick"
				aria-pressed={on}
				title={s.shelf?.text}
				onclick={() => {
					open = false;
					onpick(s.id);
				}}
			>
				{s.label}
				{#if marked && s.shelf && s.shelf.state !== 'upcoming'}
					<span class="mark" aria-hidden="true">
						{#if s.shelf.state === 'all'}<Check size={14} strokeWidth={3} />{:else}<span
								class="ring"
								style:--have="{(s.shelf.have / s.shelf.aired) * 100}%"
							></span>{/if}
					</span>
					<span class="sr-only">, {s.shelf.text}</span>
				{/if}
			</button>
			{#if on && menu}
				<button
					class="dots"
					aria-label="{s.label} actions"
					aria-haspopup="menu"
					aria-expanded={open}
					onclick={() => (open = !open)}
				>
					<Ellipsis size={20} />
				</button>
				<Menu {open} onClose={() => (open = false)} label="{s.label} actions" align="start">
					{@render menu()}
				</Menu>
			{/if}
		</div>
	{/each}
</div>

<style>
	.seasons {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		margin-inline: calc(-1 * var(--gutter));
		padding: 2px var(--gutter) 14px;
		scrollbar-width: none;
	}
	.chip {
		position: relative;
		flex: none;
		display: flex;
		border-radius: var(--pill);
		background: var(--elev1);
		color: var(--text-md);
	}
	.chip:hover {
		background: var(--elev2);
	}
	.chip.on {
		background: var(--text-hi);
		color: var(--bg);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: inherit;
		font-size: var(--fs-md);
		font-weight: 650;
		white-space: nowrap;
	}
	.split .pick {
		padding-right: 8px;
	}
	.dots {
		display: grid;
		place-items: center;
		width: var(--hit);
		border-radius: 0 var(--pill) var(--pill) 0;
		border-left: 1px solid color-mix(in srgb, var(--bg) 22%, transparent);
	}
	.dots:hover {
		background: color-mix(in srgb, var(--bg) 14%, transparent);
	}
	.mark {
		display: grid;
		place-items: center;
		color: var(--ok);
	}
	.on .mark {
		color: inherit;
		opacity: 0.65;
	}
	.ring {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: conic-gradient(currentColor var(--have), transparent 0);
		box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--text-lo) 70%, transparent);
	}
</style>
