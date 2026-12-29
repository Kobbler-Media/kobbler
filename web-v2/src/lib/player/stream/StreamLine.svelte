<script lang="ts">
	import type { Snippet } from 'svelte';

	/** One stream to choose, for a title or for an IPTV channel. */
	let {
		quality,
		name,
		file = null,
		facts,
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
		facts: string;
		size?: string;
		source: string;
		state: 'playing' | 'ready' | 'waiting' | 'failed';
		label: string;
		bad?: boolean;
		/** The button at the end of the line. */
		flag?: Snippet;
		onclick: () => void;
	} = $props();
	const playing = $derived(state === 'playing');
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
			<small>
				{facts}<span class="narrow">
					{[facts && ' ', size, source].filter(Boolean).join(' · ')}
				</span>
			</small>
		</span>
		<span class="size">
			<b>{size || source}</b>{#if size}<small>{source}</small>{/if}
		</span>
		<span class={['state', state]}>{label}</span>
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
	.narrow {
		display: none;
	}
	.state {
		flex: none;
		width: 84px;
		color: var(--text-lo);
		font-size: 14px;
		font-weight: 600;
		text-align: right;
	}
	.state.ready {
		color: var(--ready, #8fcf9b);
	}
	.state.playing {
		color: var(--action);
	}
	.bad .pick > * {
		opacity: 0.5;
	}
	.bad .pick .state {
		color: var(--err);
		opacity: 1;
	}
	.bad .name b {
		text-decoration: line-through;
	}
	:global(.phone) .pick {
		gap: 10px;
		padding: 5px 8px;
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
	:global(.phone) .state {
		width: auto;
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
