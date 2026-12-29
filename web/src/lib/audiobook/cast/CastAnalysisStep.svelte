<script lang="ts">
	import type { BookCast } from '#lib/api/types.js';
	import { formatLeft } from '#lib/media/format.js';
	import { percent } from './castSteps.js';

	interface Props {
		cast: BookCast;
		analysing: boolean;
		starting: boolean;
		onResume: () => void;
		onDone: () => void;
	}

	let { cast, analysing, starting, onResume, onDone }: Props = $props();

	const PHASES: Record<string, string> = {
		chapters: 'Reading each chapter and working out who says what',
		bible: 'Gathering the characters and what they are like',
		voices: 'Designing a voice for each character'
	};

	const done = $derived(percent(cast.chapters.done, cast.chapters.total));
	const speaking = $derived(cast.characters.filter((c) => !c.narrator).length);
</script>

<section class="panel">
	{#if analysing}
		<h2>{PHASES[cast.state] ?? 'Analysing'}</h2>
		<div
			class="bar"
			role="progressbar"
			aria-label="Analysis"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={done}
		>
			<span style:width="{done}%"></span>
		</div>
		<p class="muted">
			{cast.chapters.done} of {cast.chapters.total} chapters read{#if cast.eta.analysis_seconds !== null},
				about {formatLeft(cast.eta.analysis_seconds)}{/if}
		</p>
		<p class="muted">
			This runs in the background, so you can leave the page. Speakers and voices open once it's
			done.
		</p>
		<div class="row">
			<button type="button" class="btn btn-quiet btn-sm" disabled={starting} onclick={onResume}>
				Nudge it along
			</button>
			<span class="muted small">Restarts the analysis where it stopped, if it stalled.</span>
		</div>
	{:else}
		<h2>Analysis done</h2>
		<p>
			Found <strong>{speaking}</strong> speaking {speaking === 1 ? 'part' : 'parts'} across
			<strong>{cast.lines}</strong> lines in {cast.chapters.total} chapters.
		</p>
		<div class="row">
			<button type="button" class="btn btn-primary" onclick={onDone}>
				Next: check who's speaking
			</button>
		</div>
	{/if}
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px 20px;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
	}
	h2 {
		font-size: var(--fs-lg);
	}
	.bar {
		height: 6px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
		transition: width 0.4s;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-xs);
	}
</style>
