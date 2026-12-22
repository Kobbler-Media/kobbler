<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import type { Snippet } from 'svelte';
	import ChannelLogo from './ChannelLogo.svelte';
	import {
		clock,
		minutesLabel,
		nowAndNext,
		type GuideChannel,
		type GuideProgramme
	} from './guide.js';
	import { watchChannelHref } from './links.js';

	/** One channel and what it is showing. Drawn before its programmes arrive, so `ready` says
	 *  whether an empty line means "no guide" or "not yet". */
	let {
		channel,
		programmes,
		now,
		ready = true,
		menuOpen = false,
		onmenu,
		menu
	}: {
		channel: GuideChannel;
		programmes: GuideProgramme[];
		now: number;
		ready?: boolean;
		menuOpen?: boolean;
		onmenu: (c: GuideChannel) => void;
		menu: Snippet;
	} = $props();

	const on = $derived(nowAndNext(programmes, now));
	const done = $derived(on.now ? (now - on.now.start) / (on.now.end - on.now.start) : 0);
</script>

<div class={['row', { open: menuOpen }]}>
	<a
		class="main"
		href={watchChannelHref(channel.source, channel.id)}
		aria-label="Watch {channel.name}{on.now ? `, ${on.now.title}` : ''}"
	>
		<ChannelLogo name={channel.name} logo={channel.logo} size={44} />
		<span class="txt">
			<span class={['t', { quiet: !on.now }]}>
				{#if on.now?.recording}<span class="rec" title="Set to record"></span>{/if}
				{on.now?.title ?? channel.name}
			</span>
			{#if on.now}
				<span class="bar"><span style:transform="scaleX({done})"></span></span>
				<span class="m">
					<span class="name">
						{channel.number != null ? `${channel.number} ` : ''}{channel.name}
					</span>
					<span class="left">{minutesLabel((on.now.end - now) / 60_000)} left</span>
				</span>
			{/if}
			{#if on.next}
				<span class="m next">{clock(on.next.start)} {on.next.title}</span>
			{:else if !on.now}
				<span class="m">{ready ? 'No guide for this channel' : ''}</span>
			{/if}
		</span>
	</a>
	<div class="more">
		<button
			class="icon-btn"
			aria-label="More for {channel.name}"
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			onclick={() => onmenu(channel)}
		>
			<Ellipsis size={19} />
		</button>
		{#if menuOpen}{@render menu()}{/if}
	</div>
</div>

<style>
	.row {
		position: relative;
		display: flex;
		align-items: center;
		height: 100%;
		border-radius: var(--r2);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 14px;
		height: 100%;
		padding-left: 8px;
		border-radius: var(--r2);
	}
	.txt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.t,
	.next,
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.t {
		font-weight: 650;
		line-height: 1.25;
	}
	.t.quiet {
		font-weight: 550;
		color: var(--text-md);
	}
	.m {
		display: flex;
		gap: 8px;
		color: var(--text-lo);
		font-size: var(--fs-xs);
		line-height: 1.3;
	}
	.next {
		display: block;
	}
	.name {
		flex: 0 1 auto;
		color: var(--text-md);
	}
	.left {
		flex: none;
	}
	.bar {
		height: 3px;
		border-radius: 2px;
		background: var(--elev3);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
		transform-origin: left;
	}
	.rec {
		display: inline-block;
		width: 8px;
		height: 8px;
		margin-right: 4px;
		border-radius: 50%;
		background: var(--err);
	}
	.more {
		position: relative;
		flex: none;
		color: var(--text-lo);
	}
	.more .icon-btn {
		color: inherit;
	}
	@media (hover: hover) {
		.row:hover {
			background: var(--elev1);
		}
		.more .icon-btn {
			opacity: 0;
		}
		.row:hover .icon-btn,
		.row.open .icon-btn,
		.icon-btn:focus-visible {
			opacity: 1;
		}
	}
	@media (max-width: 699px) {
		.main {
			gap: 12px;
			padding-left: 0;
		}
	}
</style>
