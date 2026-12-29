<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import X from '@lucide/svelte/icons/x';
	import Art from '#lib/ui/Art.svelte';
	import { bookCast } from '#lib/cast/bookCast.js';
	import { castState } from '#lib/cast/state.svelte.js';
	import { audio } from '#lib/state/audio.svelte.js';
	import CastButton from './CastButton.svelte';
	import SkipButton from './SkipButton.svelte';

	let { left }: { left: string } = $props();
	const book = $derived(audio.book!);
	const line = $derived(
		[
			bookCast.active && `On ${castState.deviceName ?? 'another device'}`,
			audio.chapter?.title ?? book.author
		]
			.filter(Boolean)
			.join(' · ')
	);
	const pct = $derived(audio.total > 0 ? (audio.globalTime / audio.total) * 100 : 0);
</script>

<div class="mini" style:left role="region" aria-label="Now playing">
	<span class="bar" aria-hidden="true"><span style:width="{pct}%"></span></span>
	<button
		class="who"
		onclick={() => (audio.expanded = true)}
		aria-label="Open the player for {book.title}"
	>
		<span class="cover"><Art src={book.cover} alt="" ratio="1 / 1" seed={book.title} /></span>
		<span class="text">
			<span class="t">{book.title}</span>
			<span class="c">{audio.error ?? line}</span>
		</span>
	</button>
	<div class="ctl">
		<span class="wide"><SkipButton seconds={-15} size={22} onclick={() => audio.skip(-15)} /></span>
		<button
			class="icon-btn play"
			aria-label={audio.playing ? 'Pause' : 'Play'}
			onclick={() => audio.toggle()}
			disabled={audio.loading && !audio.playing}
		>
			{#if audio.playing}<Pause size={22} fill="currentColor" />{:else}<Play
					size={22}
					fill="currentColor"
				/>{/if}
		</button>
		<span class="wide"><SkipButton seconds={30} size={22} onclick={() => audio.skip(30)} /></span>
		<CastButton />
		<button
			class="icon-btn wide"
			aria-label="Expand player"
			onclick={() => (audio.expanded = true)}
		>
			<ChevronUp size={20} />
		</button>
		<button class="icon-btn" aria-label="Stop and close the player" onclick={() => audio.stop()}>
			<X size={20} />
		</button>
	</div>
</div>

<style>
	.mini {
		position: fixed;
		right: 0;
		bottom: var(--mini-bottom, 0px);
		z-index: var(--z-miniplayer);
		display: flex;
		align-items: center;
		gap: 12px;
		height: 72px;
		padding: 0 12px 0 10px;
		background: var(--elev1);
		border-top: 1px solid var(--line-soft);
		box-shadow: var(--shadow-lift);
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		top: -1px;
		height: 3px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		text-align: left;
		min-height: var(--hit);
	}
	.cover {
		width: 52px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.text {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.t,
	.c {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.t {
		font-weight: 650;
	}
	.c {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.ctl {
		display: flex;
		align-items: center;
		gap: 2px;
		flex: none;
	}
	.play {
		background: var(--text-hi);
		color: var(--bg);
	}
	.play:hover:not(:disabled) {
		background: var(--text-md);
	}
	@media (max-width: 520px) {
		.wide {
			display: none;
		}
	}
</style>
