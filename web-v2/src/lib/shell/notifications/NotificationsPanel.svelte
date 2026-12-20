<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import type { UserNotification } from '#lib/api/types.js';
	import Segmented from '#lib/manage/Segmented.svelte';
	import { appLink } from '#lib/media/links.js';
	import { on, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import Panel from '../Panel.svelte';
	import { Inbox } from './inbox.svelte.js';
	import NotificationRow from './NotificationRow.svelte';

	let { onclose }: { onclose: () => void } = $props();

	const inbox = new Inbox();
	let sure = $state(false);
	let list = $state<HTMLElement>();
	let end = $state<HTMLElement>();
	const anyRead = $derived(inbox.items.some((n) => n.read));

	onMount(() => {
		void inbox.load();
		const fresh = () => void inbox.refresh();
		on('notification_created', fresh);
		const resync = onReconnect(fresh);
		return () => {
			off('notification_created', fresh);
			offReconnect(resync);
		};
	});

	$effect(() => {
		// Re-armed after each page: an end still in view fires again only when observed anew.
		if (!end || inbox.loading || inbox.done) return;
		const seen = new IntersectionObserver((e) => e[0].isIntersecting && void inbox.more(), {
			root: list,
			rootMargin: '300px'
		});
		seen.observe(end);
		return () => seen.disconnect();
	});

	function open(n: UserNotification) {
		void inbox.read(n);
		if (!n.entity_url) return;
		onclose();
		void goto(appLink(n.entity_url));
	}
</script>

<Panel title="Notifications" {onclose}>
	{#snippet actions()}
		<button class="act" disabled={!status.unread} onclick={() => inbox.readAll()}>
			Mark all read
		</button>
	{/snippet}
	<div class="bar">
		<Segmented
			label="Show"
			value={inbox.unreadOnly ? 'unread' : 'all'}
			onchange={(v) => inbox.load(v === 'unread')}
			options={[
				{ id: 'all', label: 'All' },
				{ id: 'unread', label: 'Unread', count: status.unread }
			]}
		/>
		{#if anyRead && !inbox.unreadOnly}
			<button
				class="act"
				class:sure
				onblur={() => (sure = false)}
				onclick={() => {
					if (sure) void inbox.clearRead();
					sure = !sure;
				}}
			>
				{sure ? 'Remove all read ones?' : 'Clear read'}
			</button>
		{/if}
	</div>
	{#if inbox.error}<p class="err" role="alert">{inbox.error}</p>{/if}
	<div class="scroll" bind:this={list}>
		{#if inbox.items.length}
			<ul>
				{#each inbox.items as n (n.id)}
					<NotificationRow
						{n}
						onopen={() => open(n)}
						onread={() => inbox.read(n)}
						onremove={() => inbox.remove(n)}
					/>
				{/each}
			</ul>
		{:else if inbox.done && !inbox.error}
			<p class="none">
				{inbox.unreadOnly
					? "You're all caught up."
					: 'Nothing yet. Arrivals and finished downloads show up here.'}
			</p>
		{/if}
		<div bind:this={end}></div>
	</div>
</Panel>

<style>
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex: none;
		padding: 4px 10px 8px 16px;
	}
	.bar :global(.seg) {
		margin: 0;
		padding: 0;
	}
	.bar :global(.seg button) {
		min-height: 36px;
		padding: 0 14px;
	}
	.act {
		min-height: var(--hit);
		padding: 0 10px;
		color: var(--action);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.act:disabled {
		color: var(--text-xlo);
	}
	.act.sure {
		color: var(--err);
	}
	.scroll {
		flex: 1;
		min-height: 160px;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 6px 8px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.none,
	.err {
		padding: 24px 12px;
		color: var(--text-lo);
	}
	.err {
		padding: 4px 18px 10px;
		color: var(--err);
	}
</style>
