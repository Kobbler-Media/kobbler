<script lang="ts">
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import type { Suggestion } from './suggest.js';

	let {
		titles,
		checking,
		found,
		failed,
		onpick,
		onjump
	}: {
		titles: Suggestion[];
		/** Providers are still being asked. What they find lands under the wall, so it is said up here. */
		checking: boolean;
		found: number;
		failed: boolean;
		onpick: (title: string) => void;
		onjump: () => void;
	} = $props();
</script>

<!-- There while it is empty too, so titles arriving push nothing down. -->
<div class="line">
	<div class="titles" aria-label="Finish the title" role="group">
		{#each titles as s (s.title)}
			<button
				tabindex="-1"
				title={s.kind}
				onmousedown={(e) => e.preventDefault()}
				onclick={() => onpick(s.title)}
			>
				{s.title}
			</button>
		{/each}
	</div>
	<div class="late" role="status">
		{#if found}
			<button class="jump" tabindex="-1" onmousedown={(e) => e.preventDefault()} onclick={onjump}>
				<ArrowDown size={14} />{found} more found
			</button>
		{/if}
		{#if checking}
			<span class="spinner" role="img" aria-label="Checking for more"></span>
		{:else if failed && !found}
			<span class="failed">Couldn't check everywhere</span>
		{/if}
	</div>
</div>

<style>
	.line {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		padding-right: 14px;
	}
	.late {
		display: flex;
		align-items: center;
		gap: 8px;
		flex: none;
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.late .jump {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		background: color-mix(in srgb, var(--action) 16%, transparent);
		color: var(--action);
		font-weight: 600;
	}
	.spinner {
		width: 14px;
		height: 14px;
		border: 2px solid color-mix(in srgb, currentColor 30%, transparent);
		border-top-color: currentColor;
		border-radius: 50%;
		animation: turn 0.8s linear infinite;
	}
	.failed {
		color: var(--warn);
	}
	@keyframes turn {
		to {
			transform: rotate(1turn);
		}
	}
	.titles {
		display: flex;
		flex: 1;
		min-width: 0;
		gap: 4px;
		height: 40px;
		padding: 0 12px;
		align-items: center;
		overflow-x: auto;
		scrollbar-width: none;
	}
	button {
		flex: none;
		min-height: 32px;
		padding: 0 10px;
		border-radius: var(--pill);
		color: var(--text-md);
		font-size: var(--fs-sm);
		white-space: nowrap;
	}
	button:hover,
	button:first-child {
		color: var(--text-hi);
	}
	button:hover {
		background: var(--elev2);
	}
</style>
