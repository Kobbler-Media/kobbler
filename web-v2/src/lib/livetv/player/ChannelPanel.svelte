<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { LivetvChannel } from '#lib/api/types.js';
	import ChannelLogo from '#lib/livetv/ChannelLogo.svelte';
	import { minutesLabel } from '#lib/livetv/guide.js';

	interface Props {
		channels: LivetvChannel[];
		activeId: string;
		now: number;
		onPick: (c: LivetvChannel) => void;
		onClose: () => void;
	}

	let { channels, activeId, now, onPick, onClose }: Props = $props();
	let favouritesOnly = $state(false);
	let list = $state<HTMLUListElement>();
	const hasFavourites = $derived(channels.some((c) => c.favourite));
	const shown = $derived(
		favouritesOnly ? channels.filter((c) => c.favourite || c.id === activeId) : channels
	);

	$effect(() => {
		list
			?.querySelector<HTMLButtonElement>('[aria-current="true"]')
			?.scrollIntoView({ block: 'center' });
	});

	function left(c: LivetvChannel): string | null {
		const end = c.now?.now?.end_time;
		return end ? `${minutesLabel((Date.parse(end) - now) / 60_000)} left` : null;
	}
</script>

<aside class="panel" aria-label="Channels">
	<header>
		<h2>Channels</h2>
		{#if hasFavourites}
			<button
				class="chip"
				aria-pressed={favouritesOnly}
				onclick={() => (favouritesOnly = !favouritesOnly)}
			>
				Favourites
			</button>
		{/if}
		<button class="icon-btn" aria-label="Close channels" onclick={onClose}><X size={22} /></button>
	</header>
	<ul bind:this={list}>
		{#each shown as c (c.id)}
			{const on = $derived(c.now?.now)}
			<li>
				<button class="row" aria-current={c.id === activeId} onclick={() => onPick(c)}>
					<span class="num">{c.lcn ?? ''}</span>
					<ChannelLogo name={c.name} logo={c.logo_url} size={40} />
					<span class="text">
						<span class="name">{c.name}</span>
						{#if on}<span class="now">{on.title}{left(c) ? ` · ${left(c)}` : ''}</span>{/if}
					</span>
				</button>
			</li>
		{/each}
	</ul>
</aside>

<style>
	.panel {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		width: min(380px, 100%);
		display: flex;
		flex-direction: column;
		background: color-mix(in srgb, var(--bg) 92%, transparent);
		border-left: 1px solid var(--line-soft);
		z-index: 5;
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: max(16px, env(safe-area-inset-top)) 12px 12px 20px;
	}
	h2 {
		flex: 1;
		font-size: var(--fs-lg);
	}
	.chip {
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	.chip[aria-pressed='true'] {
		background: var(--text-hi);
		color: var(--bg);
		border-color: var(--text-hi);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0 8px max(16px, env(safe-area-inset-bottom));
		overflow-y: auto;
		flex: 1;
	}
	.row {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 60px;
		padding: 8px 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	.row:hover {
		background: var(--elev2);
	}
	.row[aria-current='true'] {
		background: var(--elev3);
		box-shadow: inset 3px 0 0 var(--acc-live);
	}
	.num {
		width: 32px;
		flex: none;
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		text-align: right;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name,
	.now {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name {
		font-weight: 600;
	}
	.now {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	@media (max-width: 700px) {
		.panel {
			top: auto;
			width: 100%;
			height: 55%;
			border-left: 0;
			border-top: 1px solid var(--line-soft);
			border-radius: var(--r3) var(--r3) 0 0;
		}
	}
</style>
