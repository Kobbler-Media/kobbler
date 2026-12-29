<script lang="ts" module>
	export interface Back {
		href: string;
		label: string;
		onclick: (e: MouseEvent) => void;
	}
</script>

<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import type { Snippet } from 'svelte';
	import { useLayout } from './layout.svelte.js';

	/** Back, and on the right the buttons that move the picture somewhere else. */
	let { back, heading, tools }: { back: Back; heading?: Snippet; tools?: Snippet } = $props();
	const layout = useLayout();
</script>

<header class={{ phone: layout.phone }}>
	<a class="ic" href={back.href} aria-label={back.label} title={back.label} onclick={back.onclick}>
		<ChevronLeft size={24} />
	</a>
	{#if heading}{@render heading()}{:else}<span class="gap"></span>{/if}
	{@render tools?.()}
</header>

<style>
	header {
		position: absolute;
		inset: 0 0 auto;
		z-index: 3;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: max(14px, env(safe-area-inset-top)) calc(var(--right) - 10px) 14px
			calc(var(--left) - 10px);
		pointer-events: none;
	}
	header > :global(*) {
		pointer-events: auto;
	}
	.gap {
		flex: 1;
		pointer-events: none;
	}
	.phone {
		gap: 6px;
		padding: max(6px, env(safe-area-inset-top)) calc(var(--right) - 12px) 6px
			calc(var(--left) - 12px);
	}
</style>
