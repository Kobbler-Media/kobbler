<script lang="ts">
	import { copyText, toasts } from '@koblibs/ui';
	import Copy from '@lucide/svelte/icons/copy';
	import Play from '@lucide/svelte/icons/play';
	import type { Snippet } from 'svelte';
	import {
		mediaRootClipUrl,
		mediaRootFrameUrl,
		probeMediaRootFile,
		type FileProbe
	} from '#lib/api/media-roots.js';
	import { detailFacts } from './facts.js';
	import type { SortRow } from './inbox.js';

	let { row, video, actions }: { row: SortRow; video: boolean; actions: Snippet } = $props();

	const STILLS = [0.1, 0.35, 0.6, 0.85];

	let probe = $state<FileProbe | null>(null);
	let probing = $state(true);
	let playing = $state<number | null>(null);
	let broken = $state(false);

	const id = $derived(row.id);
	$effect(() => {
		const mine = id;
		probeMediaRootFile(mine)
			.then(
				(p) => {
					if (mine === id) probe = p;
				},
				() => {}
			)
			.finally(() => (probing = false));
	});

	const facts = $derived(detailFacts(row, probe));
</script>

<div class="details">
	<div class="path">
		<code>{row.item.file_path}</code>
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			onclick={() => void copyText(row.item.file_path, 'Path copied')}
		>
			<Copy size={15} aria-hidden="true" /> Copy path
		</button>
	</div>
	<p class="why">{row.why}</p>
	<dl>
		{#each facts as [k, v] (k)}<div>
				<dt>{k}</dt>
				<dd>{v}</dd>
			</div>{/each}
		{#if probing}<div>
				<dt>Video</dt>
				<dd class="muted">Reading the file…</dd>
			</div>{/if}
	</dl>
	{#if video && probe?.width}
		{#if playing !== null}
			<!-- svelte-ignore a11y_media_has_caption, a11y_autoplay -->
			<video
				src={mediaRootClipUrl(row.id, playing)}
				controls
				autoplay
				playsinline
				onerror={() => {
					playing = null;
					toasts.show('Could not play this file', { kind: 'error' });
				}}
			></video>
		{/if}
		{#if !broken}
			<div class="stills" role="group" aria-label="Look at the video">
				{#each STILLS as at (at)}
					<button
						type="button"
						class={{ on: playing === at }}
						aria-label="Play 20 seconds from {Math.round(at * 100)}% in"
						onclick={() => (playing = at)}
					>
						<img
							src={mediaRootFrameUrl(row.id, at)}
							alt=""
							loading="lazy"
							onerror={() => (broken = true)}
						/>
						<span class="play"><Play size={16} fill="currentColor" /></span>
					</button>
				{/each}
			</div>
		{/if}
	{/if}
	<div class="acts">{@render actions()}</div>
</div>

<style>
	.details {
		display: flex;
		flex-direction: column;
		gap: 10px;
		max-width: 900px;
	}
	.path {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 12px;
	}
	code {
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
		user-select: all;
	}
	.path .btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.why {
		margin: 0;
		color: var(--text-md);
	}
	dl {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px 28px;
	}
	dt {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	dd {
		margin: 0;
		font-size: var(--fs-sm);
	}
	.stills {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
	}
	.stills button {
		position: relative;
		aspect-ratio: 16 / 9;
		border-radius: var(--r1);
		overflow: hidden;
		background: var(--elev2);
	}
	.stills button.on {
		outline: 2px solid var(--action);
	}
	.stills img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.play {
		position: absolute;
		right: 6px;
		bottom: 6px;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background: rgba(12, 10, 8, 0.65);
		color: var(--cover-text);
	}
	video {
		width: 100%;
		max-height: 420px;
		border-radius: var(--r2);
		background: #000;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	@media (max-width: 699px) {
		.stills {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
