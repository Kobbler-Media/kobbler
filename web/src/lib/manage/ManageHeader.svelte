<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';

	let { title, actions }: { title: string; actions?: Snippet } = $props();

	const items = $derived([
		{ href: link('/manage/downloads'), label: 'Downloads' },
		{ href: link('/manage/sort'), label: 'To sort' },
		{ href: link('/manage/wanted'), label: 'Wanted' },
		{ href: link('/manage/activity'), label: 'Activity' },
		...(auth.isAdmin ? [{ href: link('/manage/health'), label: 'Health' }] : [])
	]);
	const here = $derived(page.url.pathname);
</script>

{#if auth.canManage}
	<nav class="sub" aria-label="Manage">
		{#each items as it (it.href)}
			<a href={it.href} aria-current={here.startsWith(it.href) ? 'page' : undefined}>{it.label}</a>
		{/each}
	</nav>
{/if}
<header class="page-head">
	<h1>{title}</h1>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
	.sub {
		display: flex;
		gap: 4px;
		margin-bottom: 16px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.sub a {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
		white-space: nowrap;
	}
	.sub a:hover {
		color: var(--text-hi);
		background: var(--elev1);
	}
	.sub a[aria-current='page'] {
		color: var(--text-hi);
		background: var(--elev2);
	}
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	@media (max-width: 699px) {
		.sub {
			margin: 0 -16px 10px;
			padding-inline: 10px;
		}
		.sub a {
			padding: 0 12px;
		}
	}
</style>
