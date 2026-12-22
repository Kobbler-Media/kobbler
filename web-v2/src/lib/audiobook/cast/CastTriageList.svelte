<script lang="ts">
	import type { BookCastUnattributedLine } from '#lib/api/types.js';
	import CastTriageItem from './CastTriageItem.svelte';
	import { lineKey } from './castSuggest.js';
	import { scenes as sceneOf } from './castTriage.js';

	interface Props {
		bookId: string;
		/** Open lines and the ones answered here, in book order. */
		lines: BookCastUnattributedLine[];
		answers: Map<string, { name: string; hue: number | null }>;
		busy: boolean;
		onPick: (l: BookCastUnattributedLine, characterId: string) => void;
		onRead: (key: string) => void;
		onChange: (key: string) => void;
	}

	let { bookId, lines, answers, busy, onPick, onRead, onChange }: Props = $props();

	const STEP = 3;
	let shown = $state(STEP);

	const all = $derived(sceneOf(lines));
	const visible = $derived(all.slice(0, shown));
</script>

<div class="list">
	{#each visible as sc (sc.key)}
		{const open = $derived(sc.lines.filter((l) => !answers.has(lineKey(l))).length)}
		<section class="scene">
			<div class="head">
				<h3>{sc.title}</h3>
				<span class="muted">{open === 0 ? 'All answered' : `${open} open`}</span>
			</div>
			<ul>
				{#each sc.lines as l (lineKey(l))}
					<CastTriageItem
						{bookId}
						line={l}
						answer={answers.get(lineKey(l))}
						{busy}
						onPick={(id) => onPick(l, id)}
						onRead={() => onRead(lineKey(l))}
						onChange={() => onChange(lineKey(l))}
					/>
				{/each}
			</ul>
		</section>
	{/each}
	<div class="foot">
		{#if shown < all.length}
			<button type="button" class="btn btn-quiet" onclick={() => (shown += STEP)}>
				Show the next scenes
			</button>
		{/if}
		<span class="muted">Scenes stay together so a back-and-forth reads in order.</span>
	</div>
</div>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: 28px;
		max-width: 1040px;
		width: 100%;
		margin-inline: auto;
	}
	.scene {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.head {
		display: flex;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
	}
	.muted {
		font-size: var(--fs-sm);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 16px;
		flex-wrap: wrap;
	}
</style>
