<script lang="ts">
	import { onDestroy, untrack, type ComponentProps, type Snippet } from 'svelte';
	import { Tabs } from '@koblibs/ui';
	import { shell } from '#lib/state/shell.svelte.js';
	import DetailHero from './DetailHero.svelte';

	/** The one layout every movie, show, season and episode page uses, in the library or not:
	 *  hero, tabs, then the open tab's content. Content that isn't a rail wraps in `.pad`. */
	let {
		hero,
		rating,
		pills,
		actions,
		tabs,
		tab = $bindable(),
		label,
		children
	}: {
		hero: Omit<ComponentProps<typeof DetailHero>, 'tint' | 'rating' | 'pills' | 'actions'>;
		rating?: Snippet;
		pills?: Snippet;
		actions?: Snippet;
		tabs: { id: string; label: string }[];
		tab: string;
		/** Names the tab list: "Movie sections". */
		label: string;
		children: Snippet;
	} = $props();

	shell.overArt = true;
	onDestroy(() => shell.reset());

	let tint = $state<string>();
	const art = $derived(hero.backdrop ?? hero.poster);
	$effect(() => {
		void art;
		untrack(() => (tint = undefined));
	});
</script>

<div class="detail">
	<DetailHero {...hero} {rating} {pills} {actions} bind:tint />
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
		padding-bottom: 64px;
	}
	.panel {
		padding-top: 24px;
	}
	.panel > :global(.pad) {
		padding-inline: var(--gutter);
	}
	@media (max-width: 700px) {
		.panel {
			padding-top: 16px;
		}
	}
</style>
