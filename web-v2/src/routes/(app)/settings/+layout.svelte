<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { groupsInUse } from '#lib/settings/inUse.js';
	import { groupHref } from '#lib/settings/places.js';
	import { settingsQuery } from '#lib/settings/search-box.svelte.js';
	import SearchBox from '#lib/settings/SearchBox.svelte';
	import SearchResults from '#lib/settings/SearchResults.svelte';
	import { routePath } from '#lib/shell/active.js';
	import { link } from '#lib/shell/link.js';

	let { children } = $props();
	const path = $derived(routePath(page.route.id));
	const groupId = $derived(page.params.group ?? path.split('/')[2]);
	const groups = $derived(groupsInUse());
	const group = $derived(groups.find((g) => g.id === groupId));
	const up = $derived(
		path === '/settings'
			? null
			: path === '/settings/[group]' || path === '/settings/sections'
				? { label: 'Settings', href: link('/settings') }
				: group && { label: group.label, href: groupHref(group.id) }
	);

	// Opening a result shows its page, so the search is over. A ?find= nothing answers to becomes one.
	afterNavigate(() => {
		settingsQuery.text = untrack(() => page.data.missed ?? '');
	});
	onDestroy(() => (settingsQuery.text = ''));
</script>

<div class="page settings">
	<nav aria-label="Settings sections">
		<a class="home" href={link('/settings')}>Settings</a>
		<SearchBox />
		{#each groups as g (g.id)}
			<a href={groupHref(g.id)} aria-current={g.id === groupId ? 'page' : undefined}>{g.label}</a>
		{/each}
	</nav>
	<div class="content">
		<div class={['bar', { deep: path !== '/settings' && up?.href !== link('/settings') }]}>
			{#if up}<a class="up" href={up.href}><ChevronLeft size={18} /> {up.label}</a>{/if}
			<div class="find"><SearchBox /></div>
		</div>
		{#if settingsQuery.active}<SearchResults query={settingsQuery.text} />{/if}
		<!-- Kept in place while searching, so clearing the search returns to the page as it was. -->
		<div hidden={settingsQuery.active}>{@render children()}</div>
	</div>
</div>

<style>
	.settings {
		display: grid;
		grid-template-columns: 232px minmax(0, 1fr);
		gap: 40px;
		align-items: start;
	}
	nav {
		position: sticky;
		top: calc(var(--topbar-h) + 16px);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	nav a {
		display: flex;
		align-items: center;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--r2);
		color: var(--text-md);
		font-weight: 600;
	}
	nav a:hover {
		background: var(--elev1);
		color: var(--text-hi);
	}
	nav a[aria-current='page'] {
		background: var(--elev2);
		color: var(--text-hi);
	}
	nav .home {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
		color: var(--text-hi);
	}
	nav :global(label) {
		margin: 4px 0 10px;
	}
	.up {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-weight: 600;
		white-space: nowrap;
	}
	.up:hover {
		color: var(--text-hi);
	}
	@media (min-width: 900px) {
		.find,
		.bar:not(.deep) {
			display: none;
		}
	}
	@media (max-width: 899px) {
		.settings {
			grid-template-columns: minmax(0, 1fr);
		}
		nav {
			display: none;
		}
		.bar {
			display: flex;
			align-items: center;
			gap: 12px;
			margin-bottom: 12px;
		}
		.find {
			flex: 1;
			min-width: 0;
		}
	}
</style>
