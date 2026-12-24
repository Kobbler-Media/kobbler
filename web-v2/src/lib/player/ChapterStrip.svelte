<script lang="ts">
	import { chapterAt, scrollOver, type Chapter } from './chapters.js';
	import { findThumbnailAtTime, type ThumbnailEntry } from './thumbnails.js';
	import { formatClock } from './timeline.js';
	import { useLayout } from './ui/layout.svelte.js';
	import Thumb from './ui/Thumb.svelte';

	/** A card for each chapter. The lit card and its stretch of the bar are the same one. */
	let {
		chapters,
		thumbs,
		position,
		lit = $bindable(),
		onpick
	}: {
		chapters: Chapter[];
		thumbs: ThumbnailEntry[];
		position: number;
		lit: number | null;
		onpick: (c: Chapter) => void;
	} = $props();

	const layout = useLayout();
	let strip = $state<HTMLElement>();
	/** The one under the pointer moved the bar, so the strip stays where it is. */
	let ours = false;
	const playing = $derived(chapterAt(chapters, position));
	const at = $derived(lit ?? playing);

	function show(index: number, smooth: boolean) {
		const card = strip?.children[index] as HTMLElement | undefined;
		if (!strip || !card) return;
		const button = layout.phone && !layout.upright ? layout.button('chapters') : null;
		const b = button?.getBoundingClientRect();
		const over = b
			? (b.left + b.right) / 2 - strip.getBoundingClientRect().left
			: strip.clientWidth / 2;
		strip.scrollTo({
			left: scrollOver({ left: card.offsetLeft, width: card.offsetWidth }, over),
			behavior: smooth ? 'smooth' : 'auto'
		});
	}
	$effect(() => {
		if (strip) show(playing, false);
	});
	$effect(() => {
		const i = lit;
		if (i !== null && !ours) show(i, true);
		ours = false;
	});

	function light(index: number) {
		if (lit === index) return;
		ours = true;
		lit = index;
	}
	function key(e: KeyboardEvent) {
		const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (!by) return;
		e.preventDefault();
		e.stopPropagation();
		const to = Math.min(chapters.length - 1, Math.max(0, at + by));
		(strip?.children[to] as HTMLElement | undefined)?.focus({ preventScroll: true });
		lit = to;
	}
	const focusPlaying = (el: HTMLElement) => {
		(el.children[playing] as HTMLElement | undefined)?.focus({ preventScroll: true });
	};
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
	class="strip"
	role="listbox"
	aria-label="Chapters"
	bind:this={strip}
	onkeydown={key}
	{@attach focusPlaying}
>
	{#each chapters as c (c.index)}
		{const thumb = $derived(findThumbnailAtTime(thumbs, c.start))}
		<button
			class={{ playing: c.index === playing, lit: c.index === at }}
			role="option"
			aria-selected={c.index === playing}
			onclick={() => onpick(c)}
			onfocus={() => light(c.index)}
			onpointermove={(e) => e.pointerType === 'mouse' && light(c.index)}
		>
			<span class="still">
				{#if thumb}<Thumb entry={thumb} />{:else}<span>{c.index + 1}</span>{/if}
			</span>
			{#if c.index === playing}<em>Playing</em>{/if}
			<b>{c.name}</b>
			<small>{formatClock(c.start)}</small>
		</button>
	{/each}
</div>

<style>
	.strip {
		position: relative;
		display: flex;
		gap: 10px;
		overflow-x: auto;
		padding: 6px;
		margin: 0 -6px;
		scrollbar-width: none;
	}
	button {
		position: relative;
		flex: none;
		width: 176px;
		padding: 0 0 4px;
		border-radius: 12px;
		text-align: left;
	}
	button:focus {
		outline: none;
	}
	.still {
		display: grid;
		height: 99px;
		overflow: hidden;
		border-radius: 10px;
		background: var(--elev2);
	}
	.still > span {
		align-self: center;
		justify-self: center;
		color: var(--text-lo);
		font: 650 26px var(--font-display);
	}
	.lit .still {
		box-shadow: 0 0 0 3px var(--text-hi);
	}
	em {
		position: absolute;
		top: 6px;
		left: 6px;
		padding: 2px 9px;
		border-radius: var(--pill);
		background: var(--action);
		color: var(--on-action);
		font: 600 12.5px var(--font);
	}
	b {
		display: block;
		overflow: hidden;
		margin-top: 6px;
		font-size: 14.5px;
		font-weight: 600;
		line-height: 1.25;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.playing b {
		color: var(--action);
	}
	small {
		color: var(--text-md);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	:global(.phone) .strip {
		padding: 4px;
		margin: 0 -4px 2px;
	}
	:global(.phone) button {
		width: 150px;
	}
	:global(.phone) .still {
		height: 84px;
	}
	:global(.phone) b {
		margin-top: 4px;
		font-size: 13.5px;
	}
</style>
