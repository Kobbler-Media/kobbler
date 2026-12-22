<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import type { BookCastCharacter, BookCastDuplicate } from '#lib/api/types.js';
	import { speakerHue } from './castCharacter.js';

	interface Props {
		duplicates: BookCastDuplicate[];
		byId: Map<string, BookCastCharacter>;
		busy: boolean;
		onMerge: (d: BookCastDuplicate) => void;
		onDismiss: (d: BookCastDuplicate) => void;
	}

	let { duplicates, byId, busy, onMerge, onDismiss }: Props = $props();

	const lines = (n: number) => (n === 1 ? '1 line' : `${n} lines`);
</script>

<section class="dupes" aria-label="Looks like the same person">
	<div class="head">
		<h3>Looks like the same person</h3>
		<span class="muted">{duplicates.length} to check</span>
	</div>
	<div class="grid">
		{#each duplicates as d (d.from + d.into)}
			{const a = $derived(byId.get(d.from))}
			{const b = $derived(byId.get(d.into))}
			{#if a && b}
				<div class="card">
					<div class="pair">
						<span>{a.name} <span class="n">{lines(a.line_count)}</span></span>
						<ArrowRight size={16} aria-hidden="true" />
						<span class="into">
							<span class="dot" style:--hue={speakerHue(b.id)}></span>{b.name}
						</span>
					</div>
					<p class="why">{d.reason}</p>
					<div class="acts">
						<button type="button" class="btn btn-quiet" disabled={busy} onclick={() => onMerge(d)}>
							Merge
						</button>
						<button
							type="button"
							class="btn btn-ghost"
							disabled={busy}
							onclick={() => onDismiss(d)}
						>
							Not the same
						</button>
					</div>
				</div>
			{/if}
		{/each}
	</div>
</section>

<style>
	.dupes {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.head {
		display: flex;
		align-items: baseline;
		gap: 10px;
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
	}
	.muted {
		font-size: var(--fs-sm);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: 12px;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.pair {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		font-weight: 600;
		color: var(--text-hi);
	}
	.pair :global(svg) {
		color: var(--text-lo);
	}
	.n {
		font-size: var(--fs-sm);
		font-weight: 500;
		color: var(--text-lo);
	}
	.into {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.why {
		flex: 1;
		font-size: var(--fs-sm);
		line-height: 1.45;
		color: var(--text-md);
	}
	.acts {
		display: flex;
		gap: 6px;
	}
	@media (max-width: 700px) {
		.card:not(:first-child) {
			display: none;
		}
	}
</style>
