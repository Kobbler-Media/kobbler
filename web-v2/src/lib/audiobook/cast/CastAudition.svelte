<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import AudioLines from '@lucide/svelte/icons/audio-lines';
	import { getCastAuditionLines, renderCastAudition } from '#lib/api/cast.js';
	import type { BookCastTake, BookCastVoice } from '#lib/api/types.js';
	import { toasts, errorText } from '@koblibs/ui';
	import { freshTakes, SEEDS, takeRequest, type Take } from './castTakes.js';

	interface Props {
		bookId: string;
		voice: BookCastVoice;
		designed: boolean;
		approved: boolean;
		busy: boolean;
		onApprove: (take: Take, line: BookCastTake, withCue: boolean) => void;
	}

	let { bookId, voice, designed, approved, busy, onApprove }: Props = $props();

	let lines = $state<BookCastTake[] | null>(null);
	let lineIndex = $state(0);
	let withCue = $state(false);
	let takes = $state<Take[]>([]);
	let rendering = $state(false);
	let aborter: AbortController | null = null;

	const line = $derived(lines?.[lineIndex] ?? null);
	const stepKey = $derived(`${voice.character_id}:${voice.from_chapter}`);

	function release() {
		aborter?.abort();
		aborter = null;
		for (const t of takes) if (t.url) URL.revokeObjectURL(t.url);
		takes = [];
		rendering = false;
	}

	onDestroy(release);

	async function loadLines(characterId: string, fromChapter: number) {
		try {
			lines = (await getCastAuditionLines(bookId, characterId, fromChapter)).lines;
			lineIndex = 0;
		} catch (e) {
			lines = [];
			toasts.error('Could not load lines to audition', e);
		}
	}

	$effect(() => {
		void stepKey;
		untrack(() => {
			lines = null;
			release();
			void loadLines(voice.character_id, voice.from_chapter);
		});
	});

	async function audition() {
		if (!line) return;
		release();
		const picked = line;
		const cue = withCue;
		const ctl = new AbortController();
		aborter = ctl;
		rendering = true;
		takes = freshTakes();
		await Promise.all(
			takes.map(async (take, i) => {
				try {
					const blob = await renderCastAudition(
						bookId,
						voice.character_id,
						voice.from_chapter,
						takeRequest(picked, take.seed, cue),
						ctl.signal
					);
					const url = URL.createObjectURL(blob);
					if (ctl.signal.aborted) URL.revokeObjectURL(url);
					else takes[i].url = url;
				} catch (e) {
					if (!ctl.signal.aborted) takes[i].error = errorText(e, 'The take did not render');
				}
			})
		);
		if (aborter === ctl) rendering = false;
	}
</script>

<div class="stage">
	<span class="num">2</span>
	<div class="body">
		<h3>Hear it on one of their lines</h3>
		{#if lines === null}
			<p class="muted">Loading lines…</p>
		{:else if lines.length === 0}
			<p class="muted">No lines to audition on.</p>
		{:else}
			<div class="choices" role="radiogroup" aria-label="Audition line">
				{#each lines as l, i (`${l.segment_index}:${l.span_start}`)}
					<label class={['choice', { picked: i === lineIndex }]}>
						<input type="radio" name="line-{stepKey}" value={i} bind:group={lineIndex} />
						<span class="quote">“{l.text}”</span>
						<span class="meta">Ch. {l.chapter_index + 1}{l.cue ? ` · ${l.cue}` : ''}</span>
					</label>
				{/each}
			</div>
			<div class="row">
				{#if line?.cue}
					<label class="check">
						<input type="checkbox" bind:checked={withCue} /> Deliver it {line.cue}
					</label>
				{/if}
				<span class="spacer"></span>
				<button
					type="button"
					class="btn btn-primary btn-sm"
					disabled={rendering}
					onclick={audition}
				>
					<AudioLines size={16} />
					{rendering ? 'Rendering…' : `Render ${SEEDS} takes`}
				</button>
			</div>
		{/if}
	</div>
</div>

{#if takes.length > 0}
	<div class="stage">
		<span class="num">3</span>
		<div class="body">
			<h3>{designed ? 'Pick the take that sounds right' : 'Listen'}</h3>
			<ul class="takes">
				{#each takes as take, i (take.seed)}
					<li>
						<span class="muted label">Take {i + 1}</span>
						{#if take.url}
							<audio controls src={take.url}></audio>
							{#if designed && line}
								{const l = $derived(line)}
								<button
									type="button"
									class="btn btn-quiet btn-sm"
									disabled={busy}
									onclick={() => onApprove(take, l, withCue)}
								>
									{approved ? 'Use this one instead' : 'Approve this take'}
								</button>
							{/if}
						{:else if take.error}
							<span class="err">{take.error}</span>
						{:else}
							<span class="muted">Rendering…</span>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	</div>
{/if}
