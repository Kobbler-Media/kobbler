<script lang="ts">
	import type { Suggestion } from './suggest.js';

	let { titles, onpick }: { titles: Suggestion[]; onpick: (title: string) => void } = $props();
</script>

<!-- There while it is empty too, so titles arriving push nothing down. -->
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

<style>
	.titles {
		display: flex;
		flex: none;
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
