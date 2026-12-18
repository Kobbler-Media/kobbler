<script lang="ts">
	import type { Snippet } from 'svelte';
	import Search from '@lucide/svelte/icons/search';
	import Bell from '@lucide/svelte/icons/bell';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { shell } from '#lib/state/shell.svelte.js';
	import AccountMenu from './AccountMenu.svelte';
	import { ui } from '#lib/state/ui.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { link } from './link.js';

	let { solid = false, title }: { solid?: boolean; title?: Snippet } = $props();
	const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
</script>

<header class="topbar" class:solid class:detail={!!shell.back}>
	{#if shell.back}
		<a class="back icon-btn" href={shell.back.href} aria-label="Back to {shell.back.label}">
			<ChevronLeft size={22} />
		</a>
	{/if}
	<button class="search" onclick={() => ui.openPalette()} aria-label="Search or ask kobbler">
		<Search size={18} aria-hidden="true" />
		<span class="ph">Search or ask kobbler</span>
		<kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
	</button>

	<div class="title">
		{#if solid && title}{@render title()}{/if}
	</div>

	<a
		class="icon-btn ringed bell"
		href={link('/notifications')}
		aria-label="Notifications{status.unread ? `, ${status.unread} unread` : ''}"
	>
		<Bell size={20} />
		{#if status.unread}<span class="count">{status.unread > 9 ? '9+' : status.unread}</span>{/if}
	</a>
	<AccountMenu />
</header>

<style>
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
		transition:
			background 0.25s,
			border-color 0.25s;
		border-bottom: 1px solid transparent;
	}
	.topbar.solid {
		background: color-mix(in srgb, var(--bg) 94%, transparent);
		border-bottom-color: var(--line-soft);
	}
	.search {
		display: flex;
		align-items: center;
		gap: 12px;
		width: min(414px, 40vw);
		height: 44px;
		padding: 0 8px 0 18px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--bg) 62%, transparent);
		border: 1px solid color-mix(in srgb, var(--text-hi) 16%, transparent);
		color: var(--text-lo);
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
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.bell {
		position: relative;
	}
	.count {
		position: absolute;
		top: -2px;
		right: -2px;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: var(--pill);
		background: var(--action);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
		display: grid;
		place-items: center;
	}
	@media (max-width: 760px) {
		.search {
			display: none;
		}
		/* The Search tab covers search on phones; a detail page keeps only the way back. */
		.back {
			display: inline-grid;
			background: rgba(12, 10, 8, 0.55);
			color: var(--cover-text);
		}
		.detail .bell,
		.detail :global(.account) {
			display: none;
		}
	}
</style>
