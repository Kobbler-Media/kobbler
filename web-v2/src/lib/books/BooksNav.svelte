<script lang="ts">
	import { page } from '$app/state';
	import { link } from '#lib/shell/link.js';

	const here = $derived(page.route.id?.replace(/^\/\(app\)/, ''));
	const places = [
		{ id: '/books', label: 'All books' },
		{ id: '/series', label: 'Series' },
		{ id: '/authors', label: 'Authors' },
		{ id: '/shelves', label: 'Shelves' }
	] as const;
</script>

<nav aria-label="Books">
	{#each places as p (p.id)}
		<a href={link(p.id)} aria-current={here === p.id ? 'page' : undefined}>{p.label}</a>
	{/each}
</nav>

<style>
	nav {
		display: flex;
		gap: 22px;
		margin-bottom: 12px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	a {
		flex: none;
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		border-bottom: 2px solid transparent;
		color: var(--text-lo);
		font-weight: 600;
	}
	a:hover {
		color: var(--text-hi);
	}
	a[aria-current] {
		color: var(--text-hi);
		border-color: var(--action);
	}
	@media (pointer: coarse) {
		a {
			min-height: var(--hit);
		}
	}
	@media (max-width: 699px) {
		nav {
			margin: -6px 0 4px;
		}
	}
</style>
