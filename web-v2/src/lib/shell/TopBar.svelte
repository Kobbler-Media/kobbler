<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { page } from '$app/state';
	import { shell } from '#lib/state/shell.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import AccountMenu from './AccountMenu.svelte';
	import JobsButton from './JobsButton.svelte';
	import NotificationsButton from './NotificationsButton.svelte';
	import { routePath } from './active.js';
	import { pageTitle } from './titles.js';
	import { backClick } from './trail.js';

	/** `hidden` slides the phone bar away while reading down a page. */
	let { hidden = false }: { hidden?: boolean } = $props();
	const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
	const title = $derived(page.data.barTitle ?? pageTitle(routePath(page.route.id)));
</script>

<header class="topbar" class:detail={!!shell.back} class:over-art={shell.overArt} class:hidden>
	{#if shell.back}
		<a
			class="back icon-btn"
			href={shell.back.href}
			aria-label="Back to {shell.back.label}"
			onclick={(e) => backClick(e, true)}
		>
			<ChevronLeft size={22} />
		</a>
	{/if}
	<button class="search" onclick={() => ui.openPalette()} aria-label="Search or ask kobbler">
		<Search size={18} aria-hidden="true" />
		<span class="ph">Search or ask kobbler</span>
		<kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
	</button>
	<div class="title">{title}</div>

	<JobsButton />
	<NotificationsButton />
	<AccountMenu />
</header>

<style>
	/* Never a solid strip: the controls float over the page and carry their own backing. */
	.topbar {
		position: sticky;
		top: 0;
		z-index: var(--z-topbar);
		display: flex;
		align-items: center;
		gap: 12px;
		height: var(--topbar-h);
		padding: 0 clamp(16px, 2.4vw, 32px);
		padding-top: env(safe-area-inset-top, 0px);
		pointer-events: none;
	}
	.topbar > :global(*) {
		pointer-events: auto;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 12px;
		width: min(414px, 40vw);
		height: 44px;
		padding: 0 8px 0 18px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--bg) 88%, transparent);
		border: 1px solid color-mix(in srgb, var(--text-hi) 16%, transparent);
		color: var(--text-md);
		text-align: left;
	}
	.search:hover {
		border-color: color-mix(in srgb, var(--text-hi) 30%, transparent);
	}
	.ph {
		flex: 1;
	}
	kbd {
		font-family: inherit;
		font-size: var(--fs-xs);
		padding: 3px 7px;
		border-radius: 6px;
		border: 1px solid var(--line);
		color: var(--text-lo);
	}
	.back {
		display: none;
	}
	.topbar > .title {
		flex: 1;
		min-width: 0;
		pointer-events: none;
	}
	@media (min-width: 700px) {
		.title {
			visibility: hidden;
		}
	}
	@media (max-width: 699px) {
		.topbar {
			gap: 4px;
			background: var(--bg);
			transition: transform 0.22s var(--ease);
		}
		.topbar.over-art {
			background: none;
		}
		.topbar.hidden {
			transform: translateY(-100%);
		}
		.title {
			font-family: var(--font-display);
			font-size: var(--fs-xl);
			font-weight: 650;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		/* The bottom tabs have Search, and everything in the account menu under More. */
		.search,
		.topbar > :global(.account) {
			display: none;
		}
		/* A detail page keeps only the way back, floating on its art. */
		.back {
			display: inline-grid;
			background: rgba(12, 10, 8, 0.55);
			color: var(--cover-text);
		}
		.detail > :global(.bell),
		.detail > :global(.jobs) {
			display: none;
		}
	}
</style>
