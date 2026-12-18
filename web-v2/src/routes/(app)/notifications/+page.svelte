<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Tv from '@lucide/svelte/icons/tv';
	import Bell from '@lucide/svelte/icons/bell';
	import X from '@lucide/svelte/icons/x';
	import * as api from '#lib/api/index.js';
	import type { UserNotification } from '#lib/api/types.js';
	import Segmented from '#lib/manage/Segmented.svelte';
	import { setQuery } from '#lib/manage/query.js';
	import { ago } from '#lib/manage/time.js';
	import { appLink } from '#lib/media/links.js';
	import { status } from '#lib/state/status.svelte.js';
	import { on, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';
	import { toasts, Confirm } from '@koblibs/ui';
	import { _PAGE } from './+page.js';

	let { data } = $props();
	let items = $derived(data.inbox.notifications);

	const pages = $derived(Math.max(1, Math.ceil(data.inbox.total / _PAGE)));
	const anyUnread = $derived(items.some((n) => !n.read) || status.unread > 0);
	const anyRead = $derived(items.some((n) => n.read) || data.inbox.total > items.length);
	let clearing = $state(false);

	const fresh = () => void invalidateAll();
	on('notification_created', fresh);
	const resync = onReconnect(fresh);
	onDestroy(() => {
		off('notification_created', fresh);
		offReconnect(resync);
	});

	async function openItem(n: UserNotification) {
		if (!n.read) {
			try {
				await api.markNotificationRead(n.id);
				items = items.map((x) => (x.id === n.id ? { ...x, read: true } : x));
				void status.refresh();
			} catch (e) {
				toasts.error('Could not mark it read', e);
			}
		}
		if (n.entity_url) await goto(appLink(n.entity_url));
	}

	async function markRead(n: UserNotification) {
		try {
			await api.markNotificationRead(n.id);
			items = items.map((x) => (x.id === n.id ? { ...x, read: true } : x));
			void status.refresh();
		} catch (e) {
			toasts.error('Could not mark it read', e);
		}
	}

	async function markAll() {
		try {
			await api.markAllNotificationsRead();
			items = items.map((x) => ({ ...x, read: true }));
			await status.refresh();
			if (data.unread) await invalidateAll();
		} catch (e) {
			toasts.error('Could not mark everything read', e);
		}
	}

	async function remove(n: UserNotification) {
		try {
			await api.deleteNotification(n.id);
			items = items.filter((x) => x.id !== n.id);
			if (!n.read) void status.refresh();
		} catch (e) {
			toasts.error('Could not remove it', e);
		}
	}

	async function clearRead() {
		const { deleted } = await api.deleteReadNotifications();
		clearing = false;
		await invalidateAll();
		toasts.show(deleted === 1 ? '1 notification cleared' : `${deleted} notifications cleared`);
	}

	const icon = (t: string | null) =>
		t === 'book'
			? BookOpen
			: t === 'movie'
				? Clapperboard
				: t && /episode|season|show|tv/.test(t)
					? Tv
					: Bell;
</script>

<svelte:head><title>Notifications · kobbler</title></svelte:head>

<div class="page narrow">
	<header class="page-head">
		<h1>Notifications</h1>
		<div class="head-actions">
			<button class="btn btn-quiet" disabled={!anyUnread} onclick={markAll}>Mark all read</button>
			<button class="btn btn-quiet" disabled={!anyRead} onclick={() => (clearing = true)}>
				Clear read
			</button>
		</div>
	</header>

	<Segmented
		label="Show"
		value={data.unread ? 'unread' : 'all'}
		onchange={(v) => setQuery({ show: v === 'unread' ? v : null, page: null })}
		options={[
			{ id: 'all', label: 'All' },
			{ id: 'unread', label: 'Unread', count: status.unread }
		]}
	/>

	{#if items.length === 0}
		<p class="empty">
			{data.unread
				? "You're all caught up."
				: 'Nothing yet. Arrivals and finished downloads show up here.'}
		</p>
	{:else}
		<ul class="list">
			{#each items as n (n.id)}
				{@const Icon = icon(n.entity_type)}
				<li class:unread={!n.read}>
					<button class="open" onclick={() => openItem(n)}>
						<span class="ic"><Icon size={18} /></span>
						<span class="body">
							<span class="t">{n.title}</span>
							<span class="m">{n.message}</span>
						</span>
						<span class="when">{ago(n.created_at)}</span>
					</button>
					{#if !n.read}
						<button
							class="dot-btn"
							aria-label="Mark {n.title} read"
							title="Mark read"
							onclick={() => markRead(n)}
						>
							<span class="dot"></span>
						</button>
					{:else}
						<span class="dot-btn" aria-hidden="true"></span>
					{/if}
					<button
						class="dot-btn remove"
						aria-label="Remove {n.title}"
						title="Remove"
						onclick={() => remove(n)}
					>
						<X size={16} />
					</button>
				</li>
			{/each}
		</ul>
		{#if pages > 1}
			<nav class="pager" aria-label="Pages">
				<button
					class="btn btn-quiet btn-sm"
					disabled={data.page === 0}
					onclick={() => setQuery({ page: data.page - 1 ? String(data.page - 1) : null })}
				>
					Newer
				</button>
				<span class="muted">Page {data.page + 1} of {pages}</span>
				<button
					class="btn btn-quiet btn-sm"
					disabled={data.page >= pages - 1}
					onclick={() => setQuery({ page: String(data.page + 1) })}
				>
					Older
				</button>
			</nav>
		{/if}
	{/if}
</div>

{#if clearing}
	<Confirm
		title="Clear read notifications?"
		message="Everything you have already read is removed. Unread ones stay."
		confirmLabel="Clear"
		onCancel={() => (clearing = false)}
		onConfirm={clearRead}
	/>
{/if}

<style>
	.narrow {
		max-width: 880px;
	}
	.list {
		list-style: none;
		margin: 20px 0 0;
		padding: 0;
		border-top: 1px solid var(--line-soft);
	}
	li {
		display: flex;
		align-items: center;
		border-bottom: 1px solid var(--line-soft);
	}
	.open {
		flex: 1;
		display: grid;
		grid-template-columns: 40px minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		min-height: 64px;
		padding: 10px 12px;
		text-align: left;
	}
	.open:hover {
		background: color-mix(in srgb, var(--elev1) 70%, transparent);
	}
	.ic {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background: var(--elev2);
		color: var(--text-md);
	}
	.unread .ic {
		background: color-mix(in srgb, var(--acc-notif) 22%, transparent);
		color: var(--acc-notif);
	}
	.body {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.t {
		font-weight: 500;
	}
	.unread .t {
		font-weight: 700;
	}
	.m {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.when {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		white-space: nowrap;
	}
	.dot-btn {
		display: grid;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
		border-radius: 50%;
	}
	.dot-btn:hover {
		background: var(--elev2);
	}
	.remove {
		color: var(--text-lo);
	}
	.remove:hover {
		color: var(--text-hi);
	}
	.head-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--acc-notif);
	}
	/* Phones: the time drops under the message so the text gets the row. */
	@media (max-width: 600px) {
		.open {
			grid-template-columns: 40px minmax(0, 1fr);
			gap: 2px 12px;
			padding-inline: 4px;
		}
		.ic {
			grid-row: span 2;
		}
		.when {
			grid-column: 2;
			font-size: var(--fs-xs);
		}
	}
	.pager {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 16px;
		margin-top: 20px;
	}
</style>
