<script lang="ts">
	import { tick } from 'svelte';
	import { getCastText } from '#lib/api/cast.js';
	import type { BookCastCharacter, BookCastText } from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import { isOpen, type TextLine } from './castPages.js';
	import CastPageText from './CastPageText.svelte';
	import { lineKey, type LineRef } from './castSuggest.js';

	interface Props {
		bookId: string;
		focus: LineRef;
		chapter: string;
		byId: Map<string, BookCastCharacter>;
		/** Bumped after an answer, to read the page again. */
		version: number;
		onPick: (key: string) => void;
	}

	let { bookId, focus, chapter, byId, version, onPick }: Props = $props();

	const BEFORE = 6;
	const AFTER = 4;
	const MORE = 10;

	let text = $state<BookCastText | null>(null);
	let from = $state(0);
	let earlier = $state<{ key: string; n: number } | null>(null);
	let loading = $state(false);

	const current = $derived(lineKey(focus));
	const atStart = $derived(text?.first == null || from <= text.first);
	const extra = $derived(earlier?.key === current ? earlier.n : 0);

	async function load(a: number, b: number) {
		loading = true;
		try {
			text = await getCastText(bookId, a, b);
			from = a;
			// On a phone the answer sheet covers the bottom of the screen, so bring the line up top.
			if (innerWidth <= 700) {
				await tick();
				document
					.querySelector(`[data-line="${current}"]`)
					?.scrollIntoView({ block: 'start', behavior: 'smooth' });
			}
		} catch (e) {
			toasts.error('Could not read the page', e);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void version;
		const a = Math.max(0, focus.segment_index - BEFORE - extra);
		void load(a, focus.segment_index + AFTER);
	});

	const clickable = (l: TextLine) => isOpen(l) && lineKey(l) !== current;
</script>

<section class="window" aria-label="The page">
	<div class="head">
		<h3>{chapter}</h3>
		<span class="spacer"></span>
		{#if !atStart}
			<button
				type="button"
				class="btn btn-ghost btn-sm"
				disabled={loading}
				onclick={() => (earlier = { key: current, n: extra + MORE })}
			>
				Show earlier
			</button>
		{/if}
	</div>
	<article>
		{#if text}
			<CastPageText
				paragraphs={text.paragraphs}
				lines={text.lines}
				{byId}
				{current}
				{clickable}
				label={() => 'Answer this line next'}
				onLine={(l) => onPick(lineKey(l))}
			/>
		{:else}
			<p class="muted">Loading the page…</p>
		{/if}
	</article>
	<div class="key">
		<span><span class="swatch now"></span>The line you are answering</span>
		<span><span class="swatch open"></span>Also unknown: click one to answer it instead</span>
	</div>
</section>

<style>
	.window {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
	}
	.spacer {
		flex: 1;
	}
	article {
		padding: 28px 32px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.key {
		display: flex;
		gap: 8px 18px;
		flex-wrap: wrap;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.key > span {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.swatch {
		width: 22px;
		height: 12px;
		border-radius: 3px;
	}
	.swatch.now {
		background: color-mix(in srgb, var(--action) 26%, transparent);
	}
	.swatch.open {
		height: 0;
		border-top: 2px dashed var(--action);
		border-radius: 0;
	}
	article :global([data-line]) {
		scroll-margin-top: calc(var(--topbar-h) + 48px);
	}
	@media (max-width: 700px) {
		article {
			padding: 0;
			background: none;
			border: 0;
		}
		.key {
			display: none;
		}
		h3 {
			font-size: var(--fs-sm);
			font-family: var(--font);
			color: var(--text-lo);
		}
	}
</style>
