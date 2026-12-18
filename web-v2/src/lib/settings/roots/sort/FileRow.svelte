<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SortRow } from './inbox.js';
	import Tick from './Tick.svelte';

	let {
		row,
		lead,
		title,
		sub,
		selected,
		open,
		ontick,
		ontap,
		actions,
		badge
	}: {
		row: SortRow;
		lead?: string;
		title: string;
		sub: string;
		selected: boolean;
		open: boolean;
		ontick: (e: MouseEvent) => void;
		/** Opens the row's details when nothing is selected, else adds it to the selection. */
		ontap: (e: MouseEvent) => void;
		actions: Snippet;
		badge?: string;
	} = $props();

	const CONF = { sure: 'Sure', likely: 'Likely', you: 'Set by you' } as const;
</script>

<div class="file" class:selected>
	<div class="row">
		<Tick on={selected} label="Select {row.item.file_name}" onclick={ontick} />
		<button type="button" class="main" aria-expanded={open} onclick={ontap}>
			{#if lead !== undefined}<span class="lead" class:unknown={lead === '?'}>{lead}</span>{/if}
			<span class="text">
				<span class="title">
					<span class="name">{title}</span>{#if badge}<span class="badge">{badge}</span>{/if}
				</span>
				<span class="sub">{sub}</span>
				<span class="meta-phone">
					{[row.quality, row.confidence ? CONF[row.confidence] : ''].filter(Boolean).join(' · ')}
				</span>
			</span>
			<span class="q">{row.quality}</span>
			<span class="conf {row.confidence ?? ''}">
				{#if row.confidence}<span class="dot" aria-hidden="true"></span>{CONF[row.confidence]}{/if}
			</span>
		</button>
	</div>
	{#if open}
		<div class="more">
			<p>{row.why}</p>
			<div class="acts">{@render actions()}</div>
		</div>
	{/if}
</div>

<style>
	.file {
		border-top: 1px solid var(--line-soft);
	}
	.file.selected {
		background: color-mix(in srgb, var(--action) 8%, transparent);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 16px 4px 6px;
	}
	.row:hover {
		background: var(--elev2);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 52px;
		text-align: left;
	}
	.lead {
		width: 64px;
		flex: none;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--fs-md);
	}
	.lead.unknown {
		color: var(--text-lo);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.title {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.name {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.badge {
		flex: none;
		font-size: var(--fs-xs);
		font-weight: 600;
		padding: 2px 8px;
		border-radius: var(--pill);
		background: var(--elev2);
		color: var(--action);
	}
	.sub,
	.meta-phone {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.meta-phone {
		display: none;
	}
	.q {
		flex: none;
		width: 150px;
		text-align: right;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.conf {
		flex: none;
		width: 104px;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.conf.sure {
		color: var(--ok);
	}
	.conf.likely {
		color: var(--warn);
	}
	.conf.you {
		color: var(--text-md);
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: currentColor;
	}
	.more {
		padding: 0 16px 14px 132px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.more p {
		margin: 0;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	@media (max-width: 699px) {
		.q,
		.conf {
			display: none;
		}
		.meta-phone {
			display: block;
		}
		.lead {
			width: 48px;
		}
		.more {
			padding-left: 16px;
		}
	}
</style>
