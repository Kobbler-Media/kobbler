<script lang="ts">
	import { onDestroy, untrack, type ComponentProps, type Snippet } from 'svelte';
	import { Tabs } from '@koblibs/ui';
	import { shell } from '#lib/state/shell.svelte.js';
	import DetailHero from './DetailHero.svelte';

	/** The one layout every movie, show, season and episode page uses, in the library or not:
	 *  hero, tabs, then the open tab's content. Content that isn't a rail wraps in `.pad`. */
	let {
		hero,
		scores,
		rating,
		pills,
		actions,
		tabs,
		tab = $bindable(),
		label,
		children
	}: {
		hero: Omit<
			ComponentProps<typeof DetailHero>,
			'tint' | 'scores' | 'rating' | 'pills' | 'actions'
		>;
		scores?: Snippet;
		rating?: Snippet;
		pills?: Snippet;
		actions?: Snippet;
		tabs: { id: string; label: string }[];
		tab: string;
		/** Names the tab list: "Movie sections". */
		label: string;
		children: Snippet;
	} = $props();

	onDestroy(shell.runArtUnderBar());

	let tint = $state<string>();
	const art = $derived(hero.backdrop ?? hero.poster);
	$effect(() => {
		void art;
		untrack(() => (tint = undefined));
	});
</script>

<div class="detail">
	<DetailHero {...hero} {scores} {rating} {pills} {actions} bind:tint />
	{#if tabs.length > 1}
		<Tabs {tabs} bind:value={tab} {label} />
		<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
			{@render children()}
		</div>
	{:else}
		<div class="panel">{@render children()}</div>
	{/if}
</div>

<style>
	.detail {
		--gutter: clamp(16px, 3vw, 48px);
		--section-gap: 32px;
		padding-bottom: 64px;
	}
	/* The one place that spaces a title's sections apart; none of them brings a margin of its own. */
	.panel {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--section-gap);
		padding-top: var(--section-gap);
	}
	.panel > :global(.rail) {
		margin-block: 0 -10px;
	}
	.panel > :global(.rail > header) {
		margin-bottom: 6px;
	}
	/* The arrows are taller than the title beside them, and would push it down. */
	.panel > :global(.rail > header .nav) {
		margin-block: -9px;
	}
	.panel > :global(.pad:not(:has(*))) {
		display: none;
	}
	.panel > :global(.pad) {
		padding-inline: var(--gutter);
	}
	@media (max-width: 700px) {
		.detail {
			--section-gap: 24px;
		}
	}
</style>
