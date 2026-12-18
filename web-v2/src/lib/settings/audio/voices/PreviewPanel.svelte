<script lang="ts">
	import { onDestroy } from 'svelte';
	import { FaTranscript, type FaEvent, advanced } from '@koblibs/ui';
	import { SpeechTest } from '../speech.svelte.js';
	import { PREVIEW_TEXT } from './preset.js';

	let {
		disabledReason = '',
		open
	}: {
		/** Why Play is off (no voice yet); empty when it can play. */
		disabledReason?: string;
		open: (text: string, signal: AbortSignal) => Promise<AsyncIterable<FaEvent>>;
	} = $props();

	let text = $state(PREVIEW_TEXT);
	const test = new SpeechTest();
	onDestroy(() => test.stop());

	const said = $derived(text.trim() || PREVIEW_TEXT);
	const ms = (n: number | undefined) => (n == null ? '' : `${Math.round(n)} ms`);

	function play() {
		const t = said;
		void test.play(t, (signal) => open(t, signal));
	}
</script>

<fieldset class="preview">
	<legend>Listen</legend>
	<textarea class="input" rows="2" aria-label="Text to read" maxlength="4000" bind:value={text}
	></textarea>
	<div class="row">
		{#if test.busy}
			<button type="button" class="btn btn-quiet btn-sm" onclick={() => test.stop()}>
				{test.loading ? 'Starting…' : 'Stop'}
			</button>
		{:else}
			<button type="button" class="btn btn-quiet btn-sm" disabled={!!disabledReason} onclick={play}>
				Play
			</button>
		{/if}
		{#if disabledReason}<span class="muted small">{disabledReason}</span>{/if}
	</div>
	{#if test.fa}
		<div class="words"><FaTranscript text={said} activeWordIndex={test.fa.activeWordIndex} /></div>
		{#if advanced.on}
			<p class="meta">
				{[
					test.fa.state,
					test.fa.words.length ? `${test.fa.words.length} words aligned` : '',
					test.fa.timings.ttfaMs != null ? `first audio ${ms(test.fa.timings.ttfaMs)}` : '',
					test.fa.timings.firstAlignMs != null
						? `first alignment ${ms(test.fa.timings.firstAlignMs)}`
						: '',
					test.fa.timings.audioMs != null
						? `audio ${(test.fa.timings.audioMs / 1000).toFixed(2)} s`
						: ''
				]
					.filter(Boolean)
					.join(', ')}
			</p>
			{#if test.fa.words.length}
				<details>
					<summary>Word timings</summary>
					<table>
						<thead><tr><th>#</th><th>Word</th><th>Start (ms)</th><th>End (ms)</th></tr></thead>
						<tbody>
							{#each test.fa.words as w (w.globalWordIndex)}
								<tr class:on={w.globalWordIndex === test.fa.activeWordIndex}>
									<td>{w.globalWordIndex}</td><td>{w.text}</td><td>{w.t0Ms}</td><td>{w.t1Ms}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</details>
			{/if}
		{/if}
	{/if}
	{#if test.error}<p class="err" role="alert">{test.error}</p>{/if}
</fieldset>

<style>
	.preview {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		padding: 12px 14px 14px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
	}
	legend {
		padding: 0 6px;
		font-weight: 600;
		color: var(--text-md);
	}
	textarea {
		min-height: 64px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.words {
		color: var(--text-md);
	}
	.meta,
	.small {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	details {
		font-size: var(--fs-sm);
		max-height: 240px;
		overflow: auto;
	}
	summary {
		min-height: 32px;
		cursor: pointer;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		padding: 2px 8px;
		text-align: left;
	}
	tr.on {
		background: var(--elev2);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
