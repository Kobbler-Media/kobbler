<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import Art from '#lib/ui/Art.svelte';
	import { highlight, isLink, type Row } from './rows.js';

	let {
		row,
		id,
		q,
		selected,
		showOwned = false,
		showKind = false,
		tile = false,
		adding = false,
		onadd,
		onpoint,
		onopen
	}: {
		row: Row;
		id: string;
		q: string;
		selected: boolean;
		showOwned?: boolean;
		showKind?: boolean;
		tile?: boolean;
		adding?: boolean;
		/** Offers a title from a provider as one tap to add; absent for people who can't. */
		onadd?: () => void;
		onpoint: () => void;
		onopen: (e: MouseEvent) => void;
	} = $props();

	const status = $derived(
		isLink(row) && (row.status === 'wanted' || showOwned) ? row.status : undefined
	);
	const parts = $derived(highlight(row.title, q));
</script>

{#snippet body()}
	{#if isLink(row)}
		<span class="thumb" class:round={row.round} class:logo={row.logo}>
			<Art
				src={row.thumb}
				alt=""
				seed={row.title}
				fit={row.logo ? 'contain' : 'cover'}
				position="50% 20%"
			/>
		</span>
		<span class="text">
			<span class="t">{parts[0]}<mark>{parts[1]}</mark>{parts[2]}</span>
			{#if row.detail}<span class="d">{row.detail}</span>{/if}
		</span>
		{#if status}
			<span class="status" class:wanted={status === 'wanted'}>
				{#if status === 'library'}<Check size={14} strokeWidth={2.6} /> In library
				{:else}<BookmarkIcon size={13} strokeWidth={2.4} /> Wanted{/if}
			</span>
		{:else if showKind}
			<span class="kind">{row.kind}</span>
		{/if}
	{:else}
		{#if row.icon}<span class="icon"><row.icon size={18} aria-hidden="true" /></span>{/if}
		<span class="text"><span class="t">{row.title}</span></span>
		{#if row.hint}<span class="kind">{row.hint}</span>{/if}
	{/if}
{/snippet}

{#if isLink(row)}
	<div class="line" class:sel={selected} role="presentation" onpointermove={onpoint}>
		<a
			{id}
			class="row"
			role="option"
			aria-selected={selected}
			tabindex="-1"
			href={row.href}
			onclick={onopen}
		>
			{@render body()}
		</a>
		{#if onadd && row.want}
			<button
				class="icon-btn add"
				tabindex="-1"
				disabled={adding}
				aria-busy={adding}
				aria-label="Add {row.title} as wanted"
				title="Add as wanted"
				onmousedown={(e) => e.preventDefault()}
				onclick={onadd}
			>
				{#if adding}<LoaderCircle size={18} class="spin" />{:else}<Plus size={20} />{/if}
			</button>
		{/if}
	</div>
{:else}
	<button
		{id}
		class="row action"
		class:tile
		class:sel={selected}
		role="option"
		aria-selected={selected}
		tabindex="-1"
		onclick={onopen}
		onpointermove={onpoint}
	>
		{@render body()}
	</button>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 62px;
		padding: 4px 12px 4px 8px;
		border-radius: var(--r2);
		text-align: left;
	}
	.line {
		display: flex;
		align-items: center;
		border-radius: var(--r2);
	}
	.line > .row {
		flex: 1;
		min-width: 0;
	}
	.line.sel,
	.row.sel {
		background: var(--elev2);
	}
	.add {
		flex: none;
		margin-right: 6px;
		color: var(--action);
	}
	.add :global(.spin) {
		animation: turn 1s linear infinite;
	}
	@keyframes turn {
		to {
			transform: rotate(1turn);
		}
	}
	.action {
		min-height: var(--hit);
		font-size: var(--fs-md);
		color: var(--text-md);
	}
	.action.sel {
		color: var(--text-hi);
	}
	.tile {
		min-height: 46px;
		padding: 0 12px;
		background: color-mix(in srgb, var(--elev2) 60%, transparent);
	}
	.tile.sel {
		background: var(--elev3);
	}
	.thumb {
		flex: none;
		width: 36px;
		height: 54px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.thumb.round {
		width: 44px;
		height: 44px;
		margin-inline: -4px;
		border-radius: 50%;
	}
	.thumb.logo {
		width: 44px;
		height: 32px;
		margin-inline: -4px;
	}
	.icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
	}
	.tile .icon {
		width: auto;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1;
		min-width: 0;
	}
	.t {
		font-weight: 600;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		line-height: 1.3;
	}
	.d {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	mark {
		background: none;
		color: var(--action);
	}
	.kind {
		flex: none;
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.status {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		flex: none;
		padding: 3px 9px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--ok) 16%, transparent);
		color: var(--ok);
		font-size: var(--fs-xs);
		font-weight: 650;
	}
	.status.wanted {
		background: color-mix(in srgb, var(--acc-wanted) 18%, transparent);
		color: var(--acc-wanted);
	}
</style>
