<script lang="ts">
	import { tick } from 'svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import { getCastText } from '#lib/api/cast.js';
	import type { BookCastCharacter, BookCastText } from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import { speakerHue } from './castCharacter.js';
	import { cutQuotes } from './castLines.js';

	interface Props {
		bookId: string;
		characters: BookCastCharacter[];
		focus: { segment_index: number; span_start: number } | null;
		/** Bumped by the parent after an edit, to read the window again. */
		version?: number;
	}

	let { bookId, characters, focus, version = 0 }: Props = $props();

	const AROUND = 6;
	const STEP = 12;
	// The server reads at most this many paragraphs at once.
	const MOST = 200;

	let from = $state(0);
	let to = $state(0);
	let text = $state<BookCastText | null>(null);
	let loading = $state(false);
	let box = $state<HTMLDivElement>();

	const byId = $derived(new Map(characters.map((c) => [c.id, c])));
	const paragraphs = $derived.by(() => {
		if (!text) return [];
		const all = text.paragraphs;
		const bySegment = new Map<number, BookCastText['lines']>();
		for (const l of text.lines)
			bySegment.set(l.segment_index, [...(bySegment.get(l.segment_index) ?? []), l]);
		return all.map((p, i) => ({
			...p,
			newChapter: i > 0 && p.chapter_index !== all[i - 1].chapter_index,
			pieces: cutQuotes(p.text, bySegment.get(p.segment_index) ?? [])
		}));
	});
	const atStart = $derived(text?.first == null || from <= text.first);
	const atEnd = $derived(text?.last == null || to >= text.last);

	async function load(a: number, b: number, centre: boolean) {
		loading = true;
		try {
			text = await getCastText(bookId, a, b);
			from = a;
			to = b;
			if (centre) {
				await tick();
				const mark = box?.querySelector<HTMLElement>('[data-focus]');
				if (box && mark) box.scrollTop = mark.offsetTop - box.clientHeight / 2;
			}
		} catch (e) {
			toasts.error('Could not read the book', e);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void version;
		if (focus)
			void load(Math.max(0, focus.segment_index - AROUND), focus.segment_index + AROUND, true);
	});

	async function earlier() {
		const a = Math.max(text?.first ?? 0, from - STEP);
		const keep = box ? box.scrollHeight - box.scrollTop : 0;
		await load(a, Math.min(to, a + MOST - 1), false);
		await tick();
		if (box) box.scrollTop = box.scrollHeight - keep;
	}

	function later() {
		const b = to + STEP;
		void load(Math.max(from, b - MOST + 1), b, false);
	}

	function isFocus(l: { segment_index: number; span_start: number }): boolean {
		return !!focus && l.segment_index === focus.segment_index && l.span_start === focus.span_start;
	}
</script>

<div class="window">
	<div class="scroll" bind:this={box}>
		{#if !focus}
			<p class="muted">Pick a line to read it in the book.</p>
		{:else}
			{#if !atStart}
				<button type="button" class="more" disabled={loading} onclick={earlier}>
					<ChevronUp size={16} /> Earlier
				</button>
			{/if}
			{#each paragraphs as p (p.segment_index)}
				{#if p.newChapter}<hr />{/if}
				<p class="para">
					{#each p.pieces as piece, i (i)}
						{#if piece.line}
							{const who = $derived(
								piece.line.character_id ? byId.get(piece.line.character_id) : undefined
							)}
							<span
								class={['quote', { focus: isFocus(piece.line), narrated: !who }]}
								data-focus={isFocus(piece.line) || undefined}
								style:--hue={who ? speakerHue(who.id) : null}
								title={who?.name ?? (piece.line.not_speech ? 'Not speech' : 'Narration')}
							>
								{piece.text}
							</span>{#if who && !who.narrator}<span class="who" style:--hue={speakerHue(who.id)}>
									{who.name}
								</span>{/if}
						{:else}
							{piece.text}
						{/if}
					{/each}
				</p>
			{/each}
			{#if !atEnd}
				<button type="button" class="more" disabled={loading} onclick={later}>
					<ChevronDown size={16} /> Later
				</button>
			{/if}
		{/if}
	</div>
</div>

<style>
	.window {
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		overflow: hidden;
	}
	.scroll {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-height: min(46vh, 520px);
		overflow-y: auto;
		padding: 16px clamp(14px, 3vw, 32px);
	}
	.para {
		font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
		line-height: 1.8;
	}
	.quote {
		--hue: 0;
		padding: 1px 2px;
		border-radius: 4px;
		background: color-mix(in srgb, hsl(var(--hue) 70% 55%) 16%, transparent);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	.quote.narrated {
		background: none;
		color: var(--text-lo);
	}
	.quote.focus {
		background: color-mix(in srgb, var(--action) 28%, transparent);
		outline: 2px solid var(--action);
		outline-offset: 1px;
	}
	.who {
		--hue: 0;
		margin-left: 4px;
		font-family: var(--font);
		font-size: var(--fs-xs);
		padding: 0 6px;
		border-radius: var(--pill);
		border: 1px solid color-mix(in srgb, hsl(var(--hue) 70% 55%) 60%, var(--line));
		color: var(--text-lo);
		vertical-align: 2px;
		white-space: nowrap;
	}
	hr {
		width: 100%;
		border: none;
		border-top: 1px dashed var(--line);
		margin: 4px 0;
	}
	.more {
		align-self: center;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		padding: 0 12px;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.more:hover {
		color: var(--text-hi);
	}
</style>
