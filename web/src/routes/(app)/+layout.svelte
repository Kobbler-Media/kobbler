<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import Sidebar from '#lib/shell/Sidebar.svelte';
	import TopBar from '#lib/shell/TopBar.svelte';
	import BottomTabs from '#lib/shell/BottomTabs.svelte';
	import AudioDock from '#lib/audiobook/AudioDock.svelte';
	import CastDock from '#lib/cast/CastDock.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { cleanup, ensureStream, getStreamState, retryStream } from '#lib/state/events.svelte.js';
	import { routePath } from '#lib/shell/active.js';
	import { turnedOff } from '#lib/shell/menu.js';
	import TurnedOff from '#lib/shell/TurnedOff.svelte';
	import { shellLink } from '#lib/shell/shellLink.js';
	import { trackTrail } from '#lib/shell/trail.js';

	let { children } = $props();
	afterNavigate(trackTrail);
	let scrollY = $state(0);
	let width = $state(1440);

	const stream = getStreamState();
	// Detail pages always use the rail so their art gets the width.
	const path = $derived(routePath(page.route.id));
	const detail = $derived(path.includes('['));
	const off = $derived(turnedOff(path, auth.offered));
	// Settings has its own menu, so the main one steps back for the whole section.
	const rail = $derived(width < 1100 || detail || /^\/settings(\/|$)/.test(path));
	const phone = $derived(width < 700);
	const tabs = $derived(phone && !detail);

	let lastY = 0;
	let barHidden = $state(false);
	$effect(() => {
		const y = scrollY;
		if (Math.abs(y - lastY) < 8) return;
		barHidden = phone && !shell.back && y > lastY && y > 120;
		lastY = y;
	});

	// The palette is off the first paint: fetched when idle, or at once if opened first.
	let Palette = $state<Component | null>(null);
	let palettePromise: Promise<unknown> | null = null;
	function loadPalette() {
		palettePromise ??= import('#lib/shell/palette/Palette.svelte').then(
			(m) => (Palette = m.default)
		);
	}
	$effect(() => {
		if (ui.paletteOpen) loadPalette();
	});

	afterNavigate(() => {
		ui.closePalette();
		ui.closePanel();
	});

	$effect(() => {
		const opens = shellLink(page.url);
		if (!opens) return;
		void goto(opens.rest, { replace: true, reset: false }).then(() => {
			if (opens.link.open === 'search') ui.openPalette(opens.link.scope, opens.link.q);
			else ui.togglePanel('notifications');
		});
	});

	onMount(() => {
		const idle = requestIdleCallback(loadPalette, { timeout: 4000 });
		status.listen();
		void status.refresh();
		ensureStream(true);
		return () => {
			cancelIdleCallback(idle);
			cleanup();
		};
	});

	function onKeydown(e: KeyboardEvent) {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			if (ui.paletteOpen) ui.closePalette();
			else ui.openPalette();
		}
	}
</script>

<svelte:window bind:scrollY bind:innerWidth={width} onkeydown={onKeydown} />

<a class="skip sr-only" href="#main">Skip to content</a>

{#if !phone}
	<Sidebar {rail} />
{/if}

<div class={['frame', { rail, phone, bare: !tabs }]} style:--topbar-now={barHidden ? '0px' : null}>
	<TopBar hidden={barHidden} />
	{#if stream.gaveUp}
		<div class="banner" role="status">
			Live updates paused, reconnecting.
			<button onclick={() => retryStream(auth.status === 'authed')}>Retry now</button>
		</div>
	{/if}
	<main id="main">
		{#if off}
			<TurnedOff label={off.label} several={off.ids.length > 1 || off.label.endsWith('s')} />
		{:else}
			{@render children()}
		{/if}
		<AudioDock />
		<CastDock
			{phone}
			left={phone ? '0px' : rail ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)'}
		/>
	</main>
</div>

{#if tabs}
	<BottomTabs />
{/if}

{#if Palette}<Palette />{/if}

<style>
	.frame {
		margin-left: var(--sidebar-w);
		min-height: 100dvh;
		/* The top bar floats over hero art; pages pull themselves up under it. */
		--topbar-overlap: var(--topbar-h);
	}
	.frame.rail {
		margin-left: var(--sidebar-w-collapsed);
	}
	.frame.phone {
		margin-left: 0;
		padding-bottom: var(--tabs-h);
	}
	.frame.phone.bare {
		--tabs-h: env(safe-area-inset-bottom, 0px);
	}
	main {
		margin-top: calc(-1 * var(--topbar-h));
		padding-top: var(--topbar-h);
		/* No stacking context here: page dialogs must be able to rise above the top bar. */
		position: relative;
	}
	.banner {
		position: fixed;
		top: var(--topbar-h);
		left: 50%;
		transform: translateX(-50%);
		z-index: var(--z-topbar);
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 8px 8px 8px 16px;
		border-radius: var(--pill);
		background: var(--elev2);
		border: 1px solid var(--line);
		font-size: var(--fs-sm);
	}
	.banner button {
		color: var(--action);
		font-weight: 650;
		padding: 4px 10px;
	}
	.skip:focus {
		position: fixed;
		top: 8px;
		left: 8px;
		width: auto;
		height: auto;
		clip: auto;
		z-index: 100;
		padding: 8px 12px;
		background: var(--action);
		color: var(--on-action);
		border-radius: var(--r2);
	}
</style>
