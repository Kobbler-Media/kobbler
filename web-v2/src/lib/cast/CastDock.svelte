<script lang="ts">
	import Cast from '@lucide/svelte/icons/cast';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
	import Square from '@lucide/svelte/icons/square';
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { audio } from '#lib/state/audio.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import Art from '#lib/ui/Art.svelte';
	import CastBar from './CastBar.svelte';
	import CastButtons from './CastButtons.svelte';
	import CastVolume from './CastVolume.svelte';
	import { remote } from './remote.js';
	import { castState } from './state.svelte.js';

	/** What plays on the other screen, under every page. */
	let { left, phone }: { left: string; phone: boolean } = $props();

	const REJOIN_MS = 8000;
	const now = $derived(remote.now);
	const device = $derived(castState.deviceName ?? 'Connecting');
	const here = $derived(phone ? 'Play on this phone' : 'Play on this computer');

	onMount(() => {
		if (remote.now || !remote.restore()) return;
		void castState.init(auth.me?.cast_receiver_app_id);
		const gone = setTimeout(() => castState.connected || remote.lost(), REJOIN_MS);
		return () => clearTimeout(gone);
	});
	let was = false;
	$effect(() => {
		const connected = castState.connected;
		untrack(() => {
			if (was && !connected) remote.lost();
			was = connected;
		});
	});

	function playHere() {
		const href = remote.playHere();
		if (href) void goto(href);
	}
</script>

{#if now}
	<div class="spacer" aria-hidden="true"></div>
	<section
		class={['dock', { phone }]}
		data-theme="dark"
		style:left
		style:--above={audio.active ? '72px' : '0px'}
		aria-label="Playing on {device}"
	>
		<button
			class="what"
			aria-label="Open the player for {now.title}"
			onclick={() => (remote.expanded = true)}
		>
			<span class="art"><Art src={now.art} alt="" ratio="16 / 9" seed={now.title} /></span>
			<span class="text">
				<b>{now.title}</b>
				<small><Cast size={14} />{device}</small>
			</span>
		</button>
		<div class="ctl"><CastButtons live={now.live || phone} size={46} /></div>
		<div class="bar"><CastBar {now} /></div>
		<div class="volume"><CastVolume /></div>
		<button class="here" onclick={playHere}>{here}</button>
		<button class="icon small" aria-label={here} title={here} onclick={playHere}>
			<MonitorSmartphone size={21} />
		</button>
		<button class="icon" aria-label="Stop" title="Stop" onclick={() => remote.stop()}>
			<Square size={19} fill="currentColor" />
		</button>
		<button
			class="icon more"
			aria-label="Open the player"
			title="Open the player"
			onclick={() => (remote.expanded = true)}
		>
			<ChevronUp size={21} />
		</button>
	</section>
	{#if remote.expanded}
		{#await import('./CastFull.svelte') then { default: CastFull }}
			<CastFull {now} {phone} {here} onhere={playHere} />
		{/await}
	{/if}
{/if}

<style>
	.spacer {
		height: 88px;
	}
	.dock {
		position: fixed;
		right: 0;
		bottom: calc(var(--tabs-h) + var(--above));
		z-index: var(--z-miniplayer);
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 72px;
		padding: 8px 20px;
		background: var(--elev2);
		color: var(--text-hi);
	}
	.what {
		display: flex;
		flex: 0 1 250px;
		align-items: center;
		gap: 12px;
		min-width: 0;
		min-height: 48px;
		text-align: left;
	}
	.art {
		flex: none;
		width: 84px;
		overflow: hidden;
		border-radius: 8px;
	}
	.text {
		min-width: 0;
	}
	b,
	small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	b {
		display: block;
		font-weight: 650;
	}
	small {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--action);
		font-size: 13.5px;
		font-weight: 600;
	}
	.ctl {
		display: flex;
		flex: none;
		align-items: center;
		gap: 2px;
	}
	.bar {
		flex: 1;
		min-width: 120px;
		margin: 0 8px;
	}
	.volume {
		width: 140px;
	}
	.here {
		flex: none;
		min-height: 44px;
		padding: 0 16px;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		font-weight: 600;
		white-space: nowrap;
	}
	.icon {
		display: grid;
		flex: none;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
	}
	.icon:hover,
	.here:hover {
		background: rgb(255 255 255 / 0.22);
	}
	.small {
		display: none;
	}
	@media (max-width: 1240px) {
		.volume,
		.here {
			display: none;
		}
		.small {
			display: grid;
		}
	}
	/* A card above the tabs: the buttons on one line and the bar under them. */
	.phone {
		right: 8px;
		bottom: calc(var(--tabs-h) + var(--above) + 8px);
		flex-wrap: wrap;
		gap: 0;
		margin-left: 8px;
		padding: 8px 8px 4px 10px;
		border-radius: 18px;
	}
	.phone .what {
		flex: 1;
		gap: 8px;
	}
	.phone .art {
		width: 62px;
	}
	.phone b {
		font-size: 14.5px;
	}
	.phone .icon {
		width: 48px;
		height: 48px;
	}
	.phone .more {
		display: none;
	}
	.phone .bar {
		flex: 0 0 100%;
		order: 1;
		margin: 2px 0;
		padding: 0 4px;
	}
</style>
