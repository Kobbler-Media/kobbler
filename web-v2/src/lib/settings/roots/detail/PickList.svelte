<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import type { PickItem } from './match.js';

	let {
		items,
		disabled = false,
		onpick
	}: { items: PickItem[]; disabled?: boolean; onpick?: (key: string) => void } = $props();
</script>

{#snippet body(it: PickItem)}
	<span class="art"><Art src={it.art} alt="" seed={it.title} ratio="2/3" /></span>
	<span class="text">
		<span class="title">{it.title}</span>
		{#if it.sub}<span class="sub">{it.sub}</span>{/if}
	</span>
	{#if it.badge}<span class="badge">{it.badge}</span>{/if}
{/snippet}

<ul class="picks">
	{#each items as it (it.key)}
		<li>
			{#if onpick}
				<button type="button" class="item" {disabled} onclick={() => onpick(it.key)}>
					{@render body(it)}
				</button>
			{:else}
				<div class="item">{@render body(it)}</div>
			{/if}
		</li>
	{/each}
</ul>

<style>
	.picks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 64px;
		padding: 6px 10px;
		border-radius: var(--r2);
		text-align: left;
	}
	button.item:hover:not(:disabled) {
		background: var(--elev2);
	}
	button.item:disabled {
		opacity: 0.6;
	}
	.art {
		flex: none;
		width: 40px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.sub {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.badge {
		flex: none;
		color: var(--ok);
		font-size: var(--fs-sm);
		font-weight: 650;
	}
</style>
