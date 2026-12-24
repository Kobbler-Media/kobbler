<script lang="ts">
	import type { Snippet } from 'svelte';

	/** How light a programme's tint is drawn, by theme and by what the card is doing. */
	let { children }: { children: Snippet } = $props();
</script>

<div class="live-colours">{@render children()}</div>

<style>
	.live-colours {
		display: contents;
		--tint-idle: 17%;
		--tint-live: 22%;
		--tint-done: 31%;
		--tint-card: 26%;
		--tint-stage: 17%;
		--tint-picked: 36%;
		--on-tint: color-mix(in srgb, var(--text-hi) 66%, transparent);
		--on-tint-live: #ff9f78;
		--logo-plate: transparent;
		--idle-art: 0.76;
	}
	:global([data-theme='light']) .live-colours {
		--tint-idle: 89%;
		--tint-live: 85%;
		--tint-done: 76%;
		--tint-card: 82%;
		--tint-stage: 84%;
		--tint-picked: 70%;
		--on-tint: color-mix(in srgb, var(--text-hi) 74%, transparent);
		--on-tint-live: var(--acc-live);
		/* Many channel logos are white. */
		--logo-plate: #2e2a23;
		--idle-art: 1;
	}
</style>
