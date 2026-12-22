<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { BookCastCharacter, BookCastText } from '#lib/api/types.js';
	import { cutQuotes } from './castLines.js';
	import { isOpen, labelOf, paraLabels, sayer, type TextLine } from './castPages.js';
	import { lineKey } from './castSuggest.js';

	interface Props {
		paragraphs: BookCastText['paragraphs'];
		lines: TextLine[];
		byId: Map<string, BookCastCharacter>;
		/** The line being answered, highlighted. */
		current?: string | null;
		/** A speaker key to keep bright while everyone else fades. */
		focus?: string | null;
		clickable: (l: TextLine) => boolean;
		label: (l: TextLine) => string;
		onLine: (l: TextLine) => void;
		/** Under a paragraph, e.g. the picker for a line in it. */
		after?: Snippet<[number]>;
	}

	let {
		paragraphs,
		lines,
		byId,
		current = null,
		focus = null,
		clickable,
		label,
		onLine,
		after
	}: Props = $props();

	const rows = $derived.by(() => {
		const bySegment = new Map<number, TextLine[]>();
		for (const l of lines)
			bySegment.set(l.segment_index, [...(bySegment.get(l.segment_index) ?? []), l]);
		return paragraphs.map((p, i) => {
			const own = bySegment.get(p.segment_index) ?? [];
			const hasCurrent = own.some((l) => lineKey(l) === current && isOpen(l));
			return {
				...p,
				newChapter: i > 0 && p.chapter_index !== paragraphs[i - 1].chapter_index,
				hasCurrent,
				labels: hasCurrent
					? [
							{ key: 'current', name: 'This line', hue: null },
							...paraLabels(own, byId).filter((x) => x.key !== 'open')
						]
					: paraLabels(own, byId),
				pieces: cutQuotes(p.text, own)
			};
		});
	});

	function dim(l: TextLine | undefined): boolean {
		if (!focus) return false;
		return !l || sayer(l, byId) !== focus;
	}
</script>

<div class="text">
	{#each rows as p (p.segment_index)}
		{#if p.newChapter && p.chapter_index !== null}<p class="chapter">
				Chapter {p.chapter_index + 1}
			</p>{/if}
		<div class={['para', { here: p.hasCurrent }]}>
			<div class="labels">
				{#each p.labels as lb (lb.key)}
					<span
						class={[
							'label',
							{ open: lb.key === 'open', current: lb.key === 'current', quiet: lb.hue === null }
						]}
						style:--hue={lb.hue}
					>
						{#if lb.hue !== null}<span class="dot"></span>{/if}<span class="lname">{lb.name}</span>
					</span>
				{/each}
			</div>
			<p class="body">
				{#each p.pieces as piece, i (i)}
					{#if piece.line}
						{const l = $derived(piece.line)}
						{const who = $derived(sayer(l, byId))}
						{const k = $derived(lineKey(l))}
						{#if clickable(l)}
							<button
								type="button"
								class={[
									'q',
									who === 'open'
										? 'open'
										: who === 'narration' || who === 'not_speech'
											? 'plain'
											: 'said',
									{ current: k === current, dim: dim(l) }
								]}
								style:--hue={labelOf(who, byId).hue}
								aria-label={label(l)}
								data-line={k}
								onclick={() => onLine(l)}
							>
								{piece.text}
							</button>
						{:else}
							<span
								class={[
									'q',
									who === 'open'
										? 'open'
										: who === 'narration' || who === 'not_speech'
											? 'plain'
											: 'said',
									{ current: k === current, dim: dim(l) }
								]}
								style:--hue={labelOf(who, byId).hue}
								data-line={k}
							>
								{piece.text}
							</span>
						{/if}
					{:else}
						<span class={['narr', { dim: dim(undefined) }]}>{piece.text}</span>
					{/if}
				{/each}
			</p>
			{@render after?.(p.segment_index)}
		</div>
	{/each}
</div>

<style>
	.text {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.chapter {
		margin: 12px 0 4px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.para {
		display: grid;
		grid-template-columns: 112px minmax(0, 1fr);
		gap: 0 20px;
		align-items: start;
		padding: 8px 10px;
		margin: 0 -10px;
		border-radius: var(--r2);
	}
	.para.here {
		background: var(--elev2);
	}
	.labels {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		padding-top: 4px;
		min-width: 0;
	}
	.label {
		--hue: 0;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 112px;
		height: 26px;
		padding: 0 10px;
		border-radius: var(--pill);
		border: 1px solid hsl(var(--hue) 70% 55%);
		font-size: var(--fs-xs);
		font-weight: 600;
		white-space: nowrap;
	}
	.label.quiet {
		border-color: var(--line);
		color: var(--text-lo);
	}
	.label.open {
		border: 1px dashed var(--action);
		color: var(--action);
	}
	.label.current {
		border-color: var(--action);
		background: var(--action);
		color: var(--on-action);
	}
	.lname {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.label .dot {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.body {
		margin: 0;
		font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
		font-size: 18px;
		line-height: 1.75;
	}
	.narr {
		color: var(--text-lo);
	}
	.q {
		--hue: 0;
		display: inline;
		margin: 0;
		padding: 1px 2px;
		border-radius: 4px;
		font: inherit;
		text-align: left;
		color: var(--text-hi);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	button.q {
		cursor: pointer;
	}
	.q.said {
		background: color-mix(in srgb, hsl(var(--hue) 70% 55%) 16%, transparent);
		box-shadow: inset 0 -2px 0 color-mix(in srgb, hsl(var(--hue) 70% 55%) 65%, transparent);
	}
	.q.plain {
		color: var(--text-md);
	}
	.q.open {
		background: color-mix(in srgb, var(--action) 9%, transparent);
		text-decoration: underline dashed var(--action);
		text-underline-offset: 6px;
	}
	.q.current {
		background: color-mix(in srgb, var(--action) 26%, transparent);
		box-shadow: none;
		text-decoration: none;
	}
	button.q:hover {
		background: color-mix(in srgb, var(--action) 18%, transparent);
	}
	.q {
		scroll-margin-top: calc(var(--topbar-h) + 24px);
	}
	.dim {
		opacity: 0.35;
	}
	@media (max-width: 700px) {
		.para {
			grid-template-columns: minmax(0, 1fr);
			gap: 4px;
		}
		.labels {
			flex-direction: row;
			flex-wrap: wrap;
			padding-top: 0;
		}
		.label {
			height: 24px;
		}
		.body {
			font-size: 16px;
			line-height: 1.65;
		}
	}
</style>
