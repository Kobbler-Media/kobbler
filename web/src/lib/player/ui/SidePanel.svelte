<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { useLayout } from './layout.svelte.js';

	/** A list over the right of the picture. It takes the focus when it opens, on the row in use, and
	 *  the arrow keys move between rows. */
	let {
		label,
		size = 'list',
		head,
		under,
		foot,
		children,
		beside,
		low = false,
		short = false,
		onclose
	}: {
		label: string;
		/** `wide` for rows of text, `pane` for a short form. */
		size?: 'list' | 'wide' | 'pane';
		head?: Snippet;
		/** A line under the head that stays put. */
		under?: Snippet;
		/** Under the rows, beside Close on a phone. */
		foot?: Snippet;
		children: Snippet;
		/** To the left of it: details of the focused row. */
		beside?: Snippet;
		/** On a phone, Close sits under the right thumb, which opened this. */
		low?: boolean;
		/** On a phone, no taller than its few rows. */
		short?: boolean;
		onclose: () => void;
	} = $props();

	const layout = useLayout();
	let panel = $state<HTMLElement>();
	let body = $state<HTMLElement>();

	const rows = () => [...(body?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];

	$effect(() => {
		if (!body) return;
		const list = rows();
		const first = list.find((r) => r.hasAttribute('data-now')) ?? list[0];
		(first ?? panel)?.focus({ preventScroll: true });
		first?.scrollIntoView({ block: 'center' });
	});

	function key(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if ((e.target as Element).matches('input:not([type="checkbox"])')) return;
		const list = rows();
		const at = list.indexOf((e.target as Element).closest<HTMLElement>('[data-row]')!);
		const to = {
			ArrowDown: Math.min(list.length - 1, at + 1),
			ArrowUp: Math.max(0, at - 1),
			Home: 0,
			End: list.length - 1
		}[e.key];
		if (to !== undefined && list[to]) {
			e.preventDefault();
			list[to].focus({ preventScroll: true });
			list[to].scrollIntoView({ block: 'nearest', behavior: e.repeat ? 'auto' : 'smooth' });
			return;
		}
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		const tabs = [...(panel?.querySelectorAll<HTMLElement>('[data-tab]') ?? [])];
		const on = tabs.findIndex((t) => t.getAttribute('aria-pressed') === 'true');
		const tab = tabs[on + (e.key === 'ArrowRight' ? 1 : -1)];
		if (!tab) return;
		e.preventDefault();
		tab.click();
	}
</script>

{#if beside}<div class="beside">{@render beside()}</div>{/if}
<div
	class={['panel', size, { phone: layout.phone, upright: layout.upright, low, short }]}
	role="dialog"
	aria-label={label}
	tabindex="-1"
	bind:this={panel}
	onkeydown={key}
>
	<div class="head">
		{#if head}{@render head()}{:else}<b>{label}</b><span class="gap"></span>{/if}
		{#if !layout.phone || size === 'pane'}
			<button class="close" aria-label="Close" onclick={onclose}><X size={22} /></button>
		{/if}
	</div>
	{@render under?.()}
	<div class="body" bind:this={body}>{@render children()}</div>
	{#if layout.phone && size !== 'pane'}
		{#if low}
			<div class="foot">
				<div class="gap">{@render foot?.()}</div>
				<button class="close" aria-label="Close" onclick={onclose}><X size={22} /></button>
			</div>
		{:else}
			<button class="close corner" aria-label="Close" onclick={onclose}><X size={22} /></button>
		{/if}
	{:else}
		{@render foot?.()}
	{/if}
</div>

<style>
	.panel {
		--panel-w: 500px;
		position: absolute;
		inset: 0 0 0 auto;
		z-index: 4;
		display: flex;
		flex-direction: column;
		width: min(var(--panel-w), 100%);
		padding: 0 20px 0 76px;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in srgb, var(--bg) 82%, transparent) 48px,
			var(--bg) 84px
		);
	}
	.panel:focus {
		outline: none;
	}
	.wide {
		--panel-w: 820px;
	}
	.head {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
		padding: 18px 0 10px;
	}
	.head b {
		padding-left: 12px;
		font: 650 20px var(--font-display);
	}
	.gap {
		flex: 1;
	}
	.panel :global([data-tab]),
	.panel :global(.link) {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 44px;
		padding: 0 14px;
		border-radius: var(--pill);
		color: var(--text-md);
		font-weight: 600;
		white-space: nowrap;
	}
	.panel :global([data-tab][aria-pressed='true']) {
		background: var(--text-hi);
		color: #1b1812;
	}
	.close {
		display: grid;
		flex: none;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
	}
	.close:hover {
		background: rgb(255 255 255 / 0.14);
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 8px 4px 40px;
		margin: 0 -4px;
		scrollbar-width: thin;
		overscroll-behavior: contain;
	}
	.beside {
		position: absolute;
		bottom: 28px;
		left: var(--left);
		z-index: 4;
		width: min(620px, calc(100% - 560px));
	}

	/* A short list sits at the bottom, by the thumb. */
	.phone {
		--panel-w: clamp(330px, 37vw, 440px);
		padding: 0 var(--right) 0 58px;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in srgb, var(--bg) 88%, transparent) 34px,
			var(--bg) 54px
		);
	}
	.phone .head {
		gap: 0;
		padding: 6px 0 2px;
	}
	.phone .head b {
		font-size: 17px;
	}
	.phone :global([data-tab]),
	.phone :global(.link) {
		min-height: 48px;
		padding: 0 13px;
	}
	.phone .body {
		display: flex;
		flex-direction: column;
		padding: 8px 2px max(8px, env(safe-area-inset-bottom));
		margin: 0 -2px;
		scrollbar-width: none;
	}
	.phone:not(.pane) .body > :global(:first-child) {
		margin-top: auto;
	}
	.phone .body > :global(*) {
		flex-shrink: 0;
	}
	.phone .close {
		width: 48px;
		height: 48px;
	}
	.corner {
		position: absolute;
		bottom: 10px;
		left: 0;
		background: var(--elev2);
	}
	.phone.wide {
		--panel-w: calc(100% - var(--side) - 60px);
		padding-left: 16px;
		background: var(--bg);
	}
	.phone.short {
		--panel-w: min(480px, calc(100% - var(--side) - 60px));
		top: auto;
		max-height: 100%;
		border-radius: 18px 0 0;
	}
	.phone.pane {
		padding-left: 16px;
		background: var(--bg);
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 4px 0 8px;
	}
	.upright,
	.upright.wide {
		--panel-w: 100%;
		top: 26%;
		padding: 0 12px;
		border-radius: 18px 18px 0 0;
		background: var(--bg);
	}
	/* A list with nothing at its head to stay under the thumb is only as tall as its rows. */
	.upright.low {
		top: auto;
		max-height: 74%;
	}
	.upright .corner {
		position: static;
		margin: 4px 0 10px;
	}
	:global(.phone) .beside {
		bottom: 14px;
		width: calc(100% - clamp(330px, 37vw, 440px) - var(--side) - 8px);
	}
	:global(.upright) .beside {
		display: none;
	}
	@media (max-width: 1000px) {
		:global(.player:not(.phone)) .beside {
			display: none;
		}
	}
</style>
