<script lang="ts">
	import { page } from '$app/state';
	import { link } from './link.js';
	import { primaryNav as allPrimary, secondaryNav } from './nav.js';
	import { forProfile } from './navGate.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { activeHref, routePath } from './active.js';
	import { asset } from '$app/paths';

	let { rail = false }: { rail?: boolean } = $props();

	const path = $derived(routePath(page.route.id));
	const primaryNav = $derived(forProfile(allPrimary, !!auth.me?.is_kids));
	const allHrefs = $derived(
		[...primaryNav, ...secondaryNav].flatMap((i) => [
			i.href,
			...(i.children ?? []).map((c) => c.href)
		])
	);
	const active = $derived(activeHref(path, allHrefs));
	const topActive = $derived(
		activeHref(
			path,
			[...primaryNav, ...secondaryNav].map((i) => i.href)
		)
	);
</script>

<nav class="sidebar" class:rail aria-label="Main">
	<a class="brand" href={link('/')} aria-label="kobbler home">
		<img src={asset('brand.png')} alt="" width="34" height="34" />
		<span class="label">kobbler</span>
	</a>

	<ul>
		{#each primaryNav as item (item.href)}
			{@const open = topActive === item.href || item.children?.some((c) => c.href === active)}
			<li>
				<a
					href={link(item.href)}
					class="item"
					class:active={topActive === item.href && (!item.children || active === item.href || rail)}
					class:parent={open && item.children}
					aria-current={topActive === item.href ? 'page' : undefined}
					title={rail ? item.label : undefined}
				>
					<item.icon size={20} strokeWidth={1.8} aria-hidden="true" />
					<span class="label">{item.label}</span>
				</a>
				{#if item.children && !rail}
					<ul class="sub">
						{#each item.children as child (child.href)}
							<li>
								<a
									href={link(child.href)}
									class="subitem"
									class:active={active === child.href && open}
								>
									{child.label}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
	</ul>

	<hr />

	<ul>
		{#each secondaryNav as item (item.href)}
			<li>
				<a
					href={link(item.href)}
					class="item"
					class:active={topActive === item.href}
					aria-current={topActive === item.href ? 'page' : undefined}
					title={rail ? item.label : undefined}
				>
					<item.icon size={20} strokeWidth={1.8} aria-hidden="true" />
					<span class="label">{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.sidebar {
		position: fixed;
		inset: 0 auto 0 0;
		width: var(--sidebar-w);
		padding: 18px 12px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		background: color-mix(in srgb, var(--bg) 92%, black);
		border-right: 1px solid var(--line-soft);
		z-index: var(--z-nav);
		overflow-y: auto;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 2px 8px 18px;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 20px;
		letter-spacing: -0.02em;
	}
	.brand img {
		border-radius: 50%;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 14px;
		height: var(--hit);
		padding: 0 14px;
		border-radius: var(--r2);
		color: var(--text-md);
		font-weight: 550;
		transition:
			background 0.15s,
			color 0.15s;
	}
	.item:hover {
		background: var(--elev1);
		color: var(--text-hi);
	}
	.item.active {
		background: var(--action);
		color: var(--on-action);
	}
	.item.parent:not(.active) {
		color: var(--text-hi);
	}
	.sub {
		margin: 2px 0 6px;
	}
	.subitem {
		display: flex;
		align-items: center;
		height: 38px;
		padding-left: 42px;
		border-radius: var(--r2);
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.subitem:hover {
		color: var(--text-hi);
		background: var(--elev1);
	}
	.subitem.active {
		color: var(--text-hi);
		background: var(--elev2);
	}
	hr {
		border: 0;
		border-top: 1px solid var(--line-soft);
		margin: 12px 12px;
	}

	.rail {
		width: var(--sidebar-w-collapsed);
		padding: 18px 10px;
		align-items: center;
	}
	.rail .label,
	.rail hr {
		display: none;
	}
	.rail .brand {
		padding: 2px 0 18px;
	}
	.rail ul {
		align-items: center;
	}
	.rail .item {
		width: 48px;
		height: 48px;
		padding: 0;
		justify-content: center;
		border-radius: var(--r3);
	}
</style>
