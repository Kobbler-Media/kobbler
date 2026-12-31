<script lang="ts">
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import CloudDownload from '@lucide/svelte/icons/cloud-download';
	import type { Snippet } from 'svelte';

	/** One stream to choose, for a title or for an IPTV channel. */
	let {
		quality,
		name,
		file = null,
		hdr = '',
		specs = [],
		facts,
		seeders,
		size = '',
		source,
		state,
		label,
		bad = false,
		flag,
		onclick
	}: {
		quality: string;
		name: string;
		file?: string | null;
		hdr?: string;
		specs?: string[];
		facts: string;
		seeders?: number;
		size?: string;
		source: string;
		state: 'playing' | 'ready' | 'waiting' | 'failed';
		/** What to say about its state; nothing for one that simply plays. */
		label: string;
		bad?: boolean;
		/** The button at the end of the line. */
		flag?: Snippet;
		onclick: () => void;
	} = $props();
	const playing = $derived(state === 'playing');
	const waiting = $derived(state === 'waiting' && !bad);
	const seeded = $derived(`${seeders} seeder${seeders === 1 ? '' : 's'}`);
</script>

<div class={['stream', { now: playing, bad }]}>
	<button
		class="pick"
		data-row
		data-now={playing || undefined}
		aria-current={playing || undefined}
		{onclick}
	>
		<b class="quality">{quality}</b>
		<span class="name">
			<b title={name}>{name}</b>
			{#if file}<small>File: {file}</small>{/if}
			<span class="specs">
				{#if waiting}
					<span class="icon" role="img" aria-label={label} title={label}>
						<CloudDownload size={17} />
					</span>
				{:else if label}
					<i class={['state', state]}>{label}</i>
				{/if}
				{#if hdr}<i class="hdr">{hdr}</i>{/if}
				{#each specs as spec (spec)}<i>{spec}</i>{/each}
				{#if facts}<span>{facts}</span>{/if}
				{#if seeders !== undefined}
					<span
						class={['icon', 'seeders', { none: !seeders }]}
						role="img"
						aria-label={seeded}
						title={seeded}
					>
						<ArrowUp size={14} strokeWidth={2.5} />{seeders}
					</span>
				{/if}
				<span class="narrow">{[size, source].filter(Boolean).join(' · ')}</span>
			</span>
		</span>
		<span class="size">
			<b>{size || source}</b>{#if size}<small>{source}</small>{/if}
		</span>
	</button>
	{@render flag?.()}
</div>

<style>
	.stream {
		display: flex;
		align-items: center;
		margin: 2px 0;
		border-radius: 12px;
	}
	.now {
		background: color-mix(in srgb, var(--action) 20%, var(--bg));
		box-shadow: inset 4px 0 var(--action);
	}
	.pick {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 14px;
		min-width: 0;
		min-height: 56px;
		padding: 8px 12px;
		border-radius: 12px;
		text-align: left;
	}
	.pick:hover {
		background: color-mix(in srgb, currentColor 10%, transparent);
	}
	.quality {
		flex: none;
		width: 52px;
		font-size: 15px;
		font-weight: 700;
	}
	.name {
		flex: 1;
		min-width: 0;
	}
	.name b,
	.name small {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name b {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
		white-space: normal;
	}
	.name b,
	.size b {
		font-size: 14.5px;
		font-weight: 600;
	}
	small {
		color: var(--text-md);
		font-size: 13px;
	}
	.size {
		flex: none;
		width: 128px;
		text-align: right;
	}
	.size > * {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.specs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin-top: 4px;
		color: var(--text-md);
		font-size: 13px;
	}
	i {
		padding: 1px 6px;
		border-radius: 5px;
		background: color-mix(in srgb, currentColor 13%, transparent);
		font-size: 11.5px;
		font-style: normal;
		font-weight: 600;
		line-height: 1.5;
	}
	i + i {
		margin-left: -3px;
	}
	.hdr,
	.state.playing {
		color: var(--action);
	}
	.state.failed {
		color: var(--err);
	}
	.icon {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}
	.seeders {
		color: var(--ok);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.seeders.none {
		color: var(--err);
	}
	.narrow {
		display: none;
	}
	.bad .quality,
	.bad .size,
	.bad .name b,
	.bad .name small,
	.bad .specs > :not(.state) {
		opacity: 0.5;
	}
	.bad .name b {
		text-decoration: line-through;
	}
	:global(.phone) .pick {
		gap: 10px;
		padding: 5px 8px 5px 12px;
	}
	:global(.phone) .name b {
		font-size: 13.5px;
	}
	:global(.phone) small {
		font-size: 12.5px;
	}
	:global(.phone) .size {
		display: none;
	}
	:global(.phone) .narrow {
		display: inline;
	}
	:global(.upright) .quality {
		width: 44px;
	}
	@media (max-width: 900px) {
		.size {
			display: none;
		}
		.narrow {
			display: inline;
		}
	}
</style>
