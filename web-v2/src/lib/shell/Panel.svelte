<script lang="ts">
	import type { Snippet } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import { registerOverlay, unregisterOverlay } from '@koblibs/ui';

	/** What a top bar button opens: a popover under the button, or a sheet from the bottom on a phone.
	 *  Its parent must be positioned and hold the button too, so pressing the button again closes it. */
	let {
		title,
		onclose,
		actions,
		children
	}: { title: string; onclose: () => void; actions?: Snippet; children: Snippet } = $props();

	const id = $props.id();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		const el = dialog;
		if (!el) return;
		const sheet = matchMedia('(max-width: 699px)').matches;
		const back = document.activeElement as HTMLElement | null;
		registerOverlay(id, () => onclose(), { lock: sheet });
		// Only a sheet covers the page; a popover leaves the rest of it usable.
		if (sheet) el.showModal();
		else el.show();
		const outside = (e: PointerEvent) => {
			if (!sheet && !el.parentElement?.contains(e.target as Node)) onclose();
		};
		document.addEventListener('pointerdown', outside, true);
		return () => {
			unregisterOverlay(id);
			document.removeEventListener('pointerdown', outside, true);
			el.close();
			back?.focus?.({ preventScroll: true });
		};
	});
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="{id}-t"
	tabindex="-1"
	autofocus
	oncancel={(e) => {
		e.preventDefault();
		onclose();
	}}
	onclick={(e) => e.target === e.currentTarget && onclose()}
>
	<div class="panel">
		<header>
			<h2 id="{id}-t">{title}</h2>
			{@render actions?.()}
			<button class="icon-btn close" aria-label="Close" onclick={onclose}><X size={20} /></button>
		</header>
		{@render children()}
	</div>
</dialog>

<style>
	dialog {
		position: absolute;
		inset: calc(100% + 8px) 0 auto auto;
		width: 420px;
		max-width: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--r4);
		background: var(--elev1);
		color: inherit;
		box-shadow: var(--shadow-lift);
		outline: none;
		overflow: hidden;
		animation: drop 0.14s var(--ease);
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	.panel {
		display: flex;
		flex-direction: column;
		max-height: min(640px, calc(100dvh - var(--topbar-h) - 24px));
	}
	header {
		display: flex;
		align-items: center;
		gap: 4px;
		flex: none;
		min-height: 52px;
		padding: 4px 8px 0 18px;
	}
	h2 {
		flex: 1;
		font-size: var(--fs-lg);
		font-weight: 700;
	}
	.close {
		display: none;
	}
	@media (max-width: 699px) {
		dialog {
			position: fixed;
			inset: auto 0 0;
			width: 100%;
			border-width: 1px 0 0;
			border-radius: var(--r4) var(--r4) 0 0;
			animation: rise 0.2s var(--ease);
		}
		dialog::backdrop {
			background: var(--scrim);
		}
		@keyframes rise {
			from {
				transform: translateY(40px);
				opacity: 0;
			}
		}
		.panel {
			max-height: calc(88dvh - env(safe-area-inset-top, 0px));
			padding-bottom: env(safe-area-inset-bottom, 0px);
		}
		.close {
			display: inline-grid;
		}
	}
</style>
