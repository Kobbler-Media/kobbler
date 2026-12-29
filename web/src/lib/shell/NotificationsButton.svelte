<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import { status } from '#lib/state/status.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	const open = $derived(ui.panel === 'notifications');
</script>

<div class="bell">
	<button
		class="icon-btn ringed"
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-label="Notifications{status.unread ? `, ${status.unread} unread` : ''}"
		onclick={() => ui.togglePanel('notifications')}
	>
		<Bell size={20} />
		{#if status.unread}
			<span class="count">{status.unread > 9 ? '9+' : status.unread}</span>
		{/if}
	</button>
	{#if open}
		{#await import('./notifications/NotificationsPanel.svelte') then { default: NotificationsPanel }}
			<NotificationsPanel onclose={() => ui.closePanel()} />
		{/await}
	{/if}
</div>

<style>
	.bell {
		position: relative;
	}
	.count {
		position: absolute;
		top: -2px;
		right: -2px;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: var(--pill);
		background: var(--action);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
		display: grid;
		place-items: center;
	}
</style>
