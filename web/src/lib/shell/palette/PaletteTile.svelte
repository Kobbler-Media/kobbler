<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import Art from '#lib/ui/Art.svelte';
	import type { ResultItem } from './results.js';

	let {
		item,
		id,
		selected,
		adding = false,
		onadd,
		onopen
	}: {
		item: ResultItem;
		id: string;
		selected: boolean;
		adding?: boolean;
		/** Offers a title from a provider as one tap to add; absent for people who can't. */
		onadd?: () => void;
		onopen: (e: MouseEvent) => void;
	} = $props();
</script>

<div class={['tile', { sel: selected }]} role="presentation">
	<a
		{id}
		role="option"
		aria-selected={selected}
		aria-label={[item.title, item.detail, item.kind].filter(Boolean).join(', ')}
		tabindex="-1"
		href={item.href}
		onclick={onopen}
	>
		<Art src={item.thumb} alt="" ratio="2 / 3" seed={item.title} />
		<span class="scrim">
			<span class="t">{item.title}</span>
			<span class="m">{[item.by || item.detail, item.kind].filter(Boolean).join(' · ')}</span>
		</span>
		{#if item.status}
			<span class="status" title={item.status === 'library' ? 'In your library' : 'Wanted'}>
				{#if item.status === 'library'}<Check size={14} strokeWidth={2.6} />{:else}<BookmarkIcon
						size={13}
						strokeWidth={2.4}
					/>{/if}
			</span>
		{/if}
	</a>
	{#if onadd && item.want}
		<button
			class="add"
			tabindex="-1"
			disabled={adding}
			aria-busy={adding}
			aria-label="Add {item.title} as wanted"
			title="Add as wanted"
			onmousedown={(e) => e.preventDefault()}
			onclick={onadd}
		>
			{#if adding}<LoaderCircle size={16} class="spin" />{:else}<Plus size={18} />{/if}
		</button>
	{/if}
</div>

<style>
	.tile {
		position: relative;
		border-radius: var(--r2);
	}
	.sel {
		outline: 3px solid var(--action);
		outline-offset: 2px;
	}
	a {
		position: relative;
		display: block;
		border-radius: var(--r2);
		overflow: hidden;
	}
	.scrim {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		padding: 28px 10px 10px;
		background: linear-gradient(to top, rgba(10, 8, 6, 0.9), rgba(10, 8, 6, 0.55) 60%, transparent);
		color: var(--cover-text);
	}
	.t {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: var(--fs-sm);
		font-weight: 650;
		line-height: 1.25;
	}
	.m {
		overflow: hidden;
		font-size: var(--fs-xs);
		opacity: 0.85;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.status,
	.add {
		position: absolute;
		top: 8px;
		right: 8px;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
	}
	.add {
		width: 30px;
		height: 30px;
		top: 5px;
		right: 5px;
	}
	.add::after {
		content: '';
		position: absolute;
		inset: -7px;
	}
	.add:hover {
		background: var(--action);
		color: var(--on-action);
	}
	@media (hover: hover) {
		.add {
			opacity: 0;
		}
		.tile:hover .add,
		.sel .add,
		.add[aria-busy='true'] {
			opacity: 1;
		}
	}
	.add :global(.spin) {
		animation: turn 1s linear infinite;
	}
	@keyframes turn {
		to {
			transform: rotate(1turn);
		}
	}
</style>
