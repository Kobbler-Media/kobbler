<script lang="ts">
	import { goto } from '$app/navigation';
	import Bell from '@lucide/svelte/icons/bell';
	import LogOut from '@lucide/svelte/icons/log-out';
	import { Avatar } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { moreSections } from '#lib/library/more.js';
	import NavList from '#lib/library/NavList.svelte';
	import { toSortTotal } from '#lib/settings/roots/sort/folders.js';

	const sections = $derived(
		moreSections({
			canManage: auth.canManage,
			isAdmin: auth.isAdmin,
			isKids: auth.isKids,
			on: auth.shown
		})
	);
	const s = $derived(status.stats);

	/** What is going on behind a link, when anything is. */
	function note(href: string): { note?: string; tone?: 'busy' | 'warn' } {
		if (href === '/manage/downloads' && s?.downloads_active)
			return { note: `${s.downloads_active} active`, tone: 'busy' };
		if (href === '/manage/sort' && toSortTotal(s))
			return { note: `${toSortTotal(s)} to sort`, tone: 'warn' };
		if (href === '/manage/activity' && status.runningJobs)
			return { note: `${status.runningJobs} running`, tone: 'busy' };
		return {};
	}

	async function signOut() {
		await auth.logout();
		await goto(link('/login'));
	}
</script>

<svelte:head><title>More · kobbler</title></svelte:head>

<div class="page">
	<div class="who">
		<Avatar name={auth.name} src={auth.me?.avatar_url} size={44} />
		<div>
			<h1>{auth.name}</h1>
			<p class="muted">{auth.roleLabel}</p>
		</div>
	</div>

	<section>
		<NavList
			rows={[
				{
					label: 'Notifications',
					icon: Bell,
					onclick: () => ui.togglePanel('notifications'),
					...(status.unread && { note: `${status.unread} unread`, tone: 'busy' as const })
				}
			]}
		/>
	</section>
	{#each sections as sec (sec.title)}
		<section>
			<h2>{sec.title}</h2>
			<NavList rows={sec.items.map((it) => ({ ...it, href: link(it.href), ...note(it.href) }))} />
		</section>
	{/each}

	<button class="out" onclick={signOut}>
		<LogOut size={20} aria-hidden="true" /> Sign out
	</button>
</div>

<style>
	.who {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-bottom: 16px;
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
	.out {
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 50px;
		padding: 0 16px;
		color: var(--err);
		font-weight: 600;
	}
</style>
