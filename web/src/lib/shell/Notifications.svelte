<script lang="ts">
	import { ui } from '#lib/state/ui.svelte.js';
</script>

{#if ui.panel === 'notifications'}
	<div>
		{#await import('./notifications/NotificationsPanel.svelte') then { default: NotificationsPanel }}
			<NotificationsPanel onclose={() => ui.closePanel()} />
		{/await}
	</div>
{/if}

<style>
	/* Where the panel hangs from: under the avatar that opens it. */
	div {
		position: absolute;
		right: clamp(16px, 2.4vw, 32px);
		bottom: 8px;
	}
</style>
