<script lang="ts">
	import { page } from '$app/state';
	import { link } from './link.js';
	import { phoneTabs as allTabs } from './nav.js';
	import { forProfile } from './navGate.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { activeHref, routePath } from './active.js';

	const phoneTabs = $derived(forProfile(allTabs, !!auth.me?.is_kids));
	const path = $derived(routePath(page.route.id));
	const active = $derived(
		activeHref(
			path,
			phoneTabs.flatMap((t) => t.href ?? [])
		)
	);
</script>

<nav class="tabs" aria-label="Main" style:--n={phoneTabs.length}>
	{#each phoneTabs as t (t.label)}
		{#if t.href}
			<a
				href={link(t.href)}
				class={{ active: active === t.href }}
				aria-current={active === t.href ? 'page' : undefined}
			>
				<span class="icon">
					<t.icon size={22} strokeWidth={1.8} aria-hidden="true" />
					{#if t.href === '/more' && status.needsAttention}
						<span class="dot" title="Something needs sorting"></span>
					{/if}
				</span>
				{t.label}
			</a>
		{:else}
			<button aria-haspopup="dialog" onclick={() => ui.openPalette()}>
				<t.icon size={22} strokeWidth={1.8} aria-hidden="true" />
				{t.label}
			</button>
		{/if}
	{/each}
</nav>

<style>
	.tabs {
		position: fixed;
		inset: auto 0 0 0;
		z-index: var(--z-nav);
		display: grid;
		grid-template-columns: repeat(var(--n), 1fr);
		padding-bottom: env(safe-area-inset-bottom, 0px);
		background: color-mix(in srgb, var(--bg) 96%, black);
		border-top: 1px solid var(--line-soft);
	}
	a,
	button {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		height: 60px;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--text-lo);
	}
	.icon {
		position: relative;
		display: grid;
	}
	.dot {
		position: absolute;
		top: -2px;
		right: -5px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--err);
	}
	a.active {
		color: var(--action);
	}
</style>
