<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import Download from '@lucide/svelte/icons/download';
	import Inbox from '@lucide/svelte/icons/inbox';
	import Clock from '@lucide/svelte/icons/clock';
	import Activity from '@lucide/svelte/icons/activity';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import UserRound from '@lucide/svelte/icons/user-round';
	import LogOut from '@lucide/svelte/icons/log-out';
	import { Menu, Avatar } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { goto } from '$app/navigation';
	import { toSortTotal } from '#lib/settings/roots/sort/folders.js';
	import { link } from './link.js';

	let open = $state(false);
	let button = $state<HTMLButtonElement>();
	const s = $derived(status.stats);
	const toSort = $derived(toSortTotal(s));

	const attention = $derived(status.needsAttention && auth.canManage);
	const label = $derived(
		[
			auth.canManage ? 'Account and manage' : 'Account',
			status.unread && `${status.unread} unread`,
			attention && 'needs attention'
		]
			.filter(Boolean)
			.join(', ')
	);

	function openNotifications() {
		// The menu item goes away with the menu, so closing the panel comes back here.
		button?.focus();
		ui.togglePanel('notifications');
	}

	async function signOut() {
		await auth.logout();
		await goto(link('/login'));
	}
</script>

<div class="account">
	<button
		bind:this={button}
		class="avatar-btn"
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label={label}
		onclick={() => (open = !open)}
	>
		<Avatar name={auth.name} src={auth.me?.avatar_url} size={40} />
		{#if attention}<span class="dot" aria-hidden="true"></span>{/if}
		{#if status.unread}<span class="dot unread" aria-hidden="true"></span>{/if}
	</button>

	<Menu {open} onClose={() => (open = false)} label="Account" width="320px">
		<div class="who">
			<Avatar name={auth.name} src={auth.me?.avatar_url} size={44} />
			<div>
				<div class="name">{auth.name}</div>
				<div class="role">{auth.roleLabel}</div>
			</div>
		</div>
		<hr />
		<button role="menuitem" onclick={openNotifications}>
			<Bell size={18} /> Notifications
			{#if status.unread}<span class="badge new">{status.unread}</span>{/if}
		</button>
		<hr />
		{#if auth.canManage}
			<div class="menu-label">Manage</div>
			<a role="menuitem" href={link('/manage/downloads')}>
				<Download size={18} /> Downloads
				{#if s?.downloads_active}<span class="badge">{s.downloads_active} active</span>{/if}
			</a>
			<a role="menuitem" href={link('/manage/sort')}>
				<Inbox size={18} /> To sort
				{#if toSort}<span class="badge warn">{toSort}</span>{/if}
			</a>
			<a role="menuitem" href={link('/manage/wanted')}><Clock size={18} /> Wanted</a>
			<a role="menuitem" href={link('/manage/activity')}>
				<Activity size={18} /> Jobs and activity
				{#if status.runningJobs}<span class="badge">{status.runningJobs} running</span>{/if}
			</a>
			{#if auth.isAdmin}
				<a role="menuitem" href={link('/manage/health')}><HeartPulse size={18} /> Server health</a>
			{/if}
			<hr />
		{/if}
		{#if auth.isAdmin}
			<a role="menuitem" href={link('/settings')}><SlidersHorizontal size={18} /> Settings</a>
		{/if}
		{#if !auth.isKids}
			{#if !auth.canManage}
				<a role="menuitem" href={link('/manage/activity')}>
					<Activity size={18} /> Jobs and activity
				</a>
			{/if}
			<a role="menuitem" href={link('/profile')}><UserRound size={18} /> Your profile</a>
		{/if}
		<button role="menuitem" onclick={signOut}><LogOut size={18} /> Sign out</button>
	</Menu>
</div>

<style>
	.account {
		position: relative;
	}
	.avatar-btn {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
		border-radius: 50%;
	}
	.dot {
		position: absolute;
		top: 1px;
		right: 1px;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--err);
		border: 2px solid var(--bg);
	}
	.dot.unread {
		top: auto;
		bottom: 1px;
		background: var(--action);
	}
	.who {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 12px 6px;
	}
	.name {
		font-weight: 650;
	}
	.role {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.badge {
		margin-left: auto;
		padding: 2px 8px;
		border-radius: var(--pill);
		font-size: var(--fs-xs);
		font-weight: 600;
		background: color-mix(in srgb, var(--acc-down) 18%, transparent);
		color: var(--acc-down);
	}
	.badge.new {
		background: color-mix(in srgb, var(--action) 18%, transparent);
		color: var(--action);
	}
	.badge.warn {
		background: color-mix(in srgb, var(--err) 18%, transparent);
		color: var(--err);
	}
</style>
