<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { link } from '#lib/shell/link.js';
	import type { Source } from './guide.js';
	import type { View } from './view.js';

	/** The one bar over every Live TV page: which source, which view, then the page's own tools.
	 *  `section` is a page with its own tabs (recordings, the antenna line-up): on a phone those
	 *  take the place of the main tabs, behind a way back. */
	let {
		title,
		current,
		source = null,
		both = false,
		group = '',
		onsource,
		back = link('/livetv'),
		section,
		tools
	}: {
		title: string;
		current: View | 'recordings' | null;
		source?: Source | null;
		both?: boolean;
		group?: string;
		onsource?: (s: Source) => void;
		/** Where a section page goes back to on a phone. */
		back?: string;
		section?: Snippet;
		tools?: Snippet;
	} = $props();

	// The strip scrolls on a phone, so the tab you are on may start out of sight.
	let strip = $state<HTMLElement>();
	$effect(() => {
		void current;
		const on = strip?.querySelector<HTMLElement>('.on');
		if (strip && on) strip.scrollLeft = on.offsetLeft - strip.offsetLeft - 24;
	});

	const view = (v: View) =>
		link('/livetv', { view: v, source: source ?? undefined, group: group || undefined });
	const tabs = $derived([
		{ id: 'now', label: 'On now', href: view('now') },
		{ id: 'guide', label: 'Guide', href: view('guide') },
		{ id: 'foryou', label: 'For you', href: view('foryou') },
		{ id: 'recordings', label: 'Recordings', href: link('/livetv/recordings') }
	]);
</script>

<header class={['live-head', { sectioned: !!section }]}>
	<h1 class="sr-only">{title}</h1>
	{#if section}
		<a class="icon-btn back" href={back} aria-label="Back to Live TV">
			<ChevronLeft size={22} />
		</a>
	{/if}
	{#if both && source}
		<select
			class="source"
			aria-label="Channels from"
			value={source}
			onchange={(e) => onsource?.(e.currentTarget.value as Source)}
		>
			<option value="tuner">Antenna</option>
			<option value="iptv">IPTV</option>
		</select>
	{/if}
	<nav class="tabs main" aria-label="Live TV" bind:this={strip}>
		{#each tabs as t (t.id)}
			<a
				href={t.href}
				class={{ on: t.id === current }}
				aria-current={t.id === current ? 'page' : undefined}
			>
				{t.label}
			</a>
		{/each}
	</nav>
	{#if section}<div class="tabs section">{@render section()}</div>{/if}
	{#if tools}<div class="tools">{@render tools()}</div>{/if}
</header>

<style>
	.live-head {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 52px;
		padding: 4px clamp(16px, 3vw, 40px) 8px;
	}
	.source {
		flex: none;
		field-sizing: content;
		height: 38px;
		padding: 0 30px 0 14px;
		border: 1px solid var(--line);
		border-radius: var(--pill);
		appearance: none;
		background: var(--elev1)
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='none' stroke='%23a49c90' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='m2 4 4 4 4-4'/%3E%3C/svg%3E")
			no-repeat right 11px center;
		color: var(--text-hi);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 650;
	}
	.tabs {
		display: flex;
		flex: 0 1 auto;
		gap: 2px;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tabs :global(a) {
		display: inline-flex;
		align-items: center;
		height: 40px;
		padding: 0 14px;
		border-radius: var(--pill);
		color: var(--text-lo);
		font-size: var(--fs-md);
		font-weight: 600;
		white-space: nowrap;
	}
	.tabs :global(a:hover) {
		color: var(--text-hi);
	}
	.tabs :global(a.on) {
		background: var(--elev2);
		color: var(--text-hi);
	}
	.section {
		align-items: center;
		padding-left: 12px;
		border-left: 1px solid var(--line);
	}
	.section :global(p) {
		padding: 0 8px;
		white-space: nowrap;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.section :global(strong) {
		color: var(--text-hi);
		font-weight: 650;
	}
	.back {
		display: none;
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-left: auto;
		flex: none;
	}
	@media (max-width: 699px) {
		.live-head {
			gap: 6px;
			min-height: 44px;
			padding: 0 8px 4px 16px;
		}
		.tools {
			gap: 0;
		}
		.tabs :global(a) {
			padding: 0 11px;
			font-size: var(--fs-sm);
		}
		.sectioned {
			padding-left: 4px;
		}
		.sectioned .back {
			display: inline-grid;
			flex: none;
		}
		.sectioned .main {
			display: none;
		}
		.section {
			padding-left: 0;
			border: 0;
		}
	}
</style>
