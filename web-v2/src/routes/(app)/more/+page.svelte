<script lang="ts">
	import { goto } from '$app/navigation';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import LogOut from '@lucide/svelte/icons/log-out';
	import { Avatar } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { moreSections } from '#lib/library/more.js';
	import { toSortTotal } from '#lib/settings/roots/sort/folders.js';

	const sections = $derived(
		moreSections({ canManage: auth.canManage, isAdmin: auth.isAdmin, isKids: auth.isKids })
	);
	const s = $derived(status.stats);

	function badge(href: string): string | null {
		if (href === '/manage/downloads' && s?.downloads_active) return `${s.downloads_active} active`;
		if (href === '/manage/sort' && toSortTotal(s)) return `${toSortTotal(s)} to sort`;
		if (href === '/manage/activity' && status.runningJobs) return `${status.runningJobs} running`;
		return null;
	}

	async function signOut() {
		await auth.logout();
		await goto(link('/login'));
	}
</script>

<svelte:head><title>More · kobbler</title></svelte:head>

<div class="page">
	<div class="who">
		<Avatar name={auth.name} src={auth.me?.avatar_url} size={56} />
		<div>
			<h1>{auth.name}</h1>
			<p class="muted">{auth.roleLabel}</p>
		</div>
	</div>

	{#each sections as sec (sec.title)}
		<section>
			<h2>{sec.title}</h2>
			<ul>
				{#each sec.items as it (it.href)}
					{@const b = badge(it.href)}
					<li>
						<a href={link(it.href)}>
							<it.icon size={20} aria-hidden="true" />
							<span class="label">{it.label}</span>
							{#if b}<span class="badge" class:warn={it.href === '/manage/sort'}>{b}</span>{/if}
							<ChevronRight size={18} aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	<section>
		<ul>
			<li>
				<button onclick={signOut}>
					<LogOut size={20} aria-hidden="true" /><span class="label">Sign out</span>
				</button>
			</li>
		</ul>
	</section>
</div>

<style>
	.who {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-bottom: 24px;
	}
	.who h1 {
		font-size: var(--fs-xl);
	}
	section {
		margin-bottom: 20px;
		max-width: 720px;
	}
	h2 {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		font-weight: 650;
		margin: 0 4px 8px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 4px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	a,
	button {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		min-height: 52px;
		padding: 0 14px;
		border-radius: var(--r2);
		text-align: left;
	}
	a:hover,
	button:hover {
		background: var(--elev2);
	}
	.label {
		flex: 1;
		font-weight: 600;
	}
	a :global(svg:last-child) {
		color: var(--text-lo);
	}
	.badge {
		padding: 2px 8px;
		border-radius: var(--pill);
		font-size: var(--fs-xs);
		font-weight: 600;
		background: color-mix(in srgb, var(--acc-down) 18%, transparent);
		color: var(--acc-down);
	}
	.badge.warn {
		background: color-mix(in srgb, var(--err) 18%, transparent);
		color: var(--err);
	}
	button {
		color: var(--err);
	}
</style>
