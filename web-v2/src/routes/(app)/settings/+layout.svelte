<script lang="ts">
	import { page } from '$app/state';
	import { GROUPS } from '#lib/settings/groups.js';
	import { SettingsSearch } from '@koblibs/ui';
	import { settingsSearch } from '#lib/settings/settingsSearch.js';
	import { routePath } from '#lib/shell/active.js';
	import { link } from '#lib/shell/link.js';

	let { children } = $props();
	const path = $derived(routePath(page.route.id));
	const index = $derived(path === '/settings');
</script>

<div class="page settings" class:index>
	{#if !index}
		<nav aria-label="Settings groups">
			<a class="home" href={link('/settings')}>Settings</a>
			<div class="find"><SettingsSearch {...settingsSearch} compact /></div>
			{#each GROUPS as g (g.id)}
				<a href={link(g.href)} aria-current={path.startsWith(g.href) ? 'page' : undefined}>
					{g.label}
				</a>
			{/each}
		</nav>
	{/if}
	<div class="content">
		{@render children()}
	</div>
</div>

<style>
	.settings {
		display: grid;
		grid-template-columns: 220px minmax(0, 1fr);
		gap: 32px;
		align-items: start;
		max-width: 1280px;
	}
	.settings.index {
		grid-template-columns: minmax(0, 1fr);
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
	.find {
		margin-bottom: 8px;
	}
	nav .home {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
		color: var(--text-hi);
		margin-bottom: 8px;
	}
	@media (max-width: 899px) {
		.settings {
			grid-template-columns: minmax(0, 1fr);
		}
		nav {
			display: none;
		}
	}
</style>
