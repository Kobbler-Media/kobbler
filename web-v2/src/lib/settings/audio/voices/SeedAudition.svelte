<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import { renderSpeechSample, type SpeechParams } from '#lib/api/settings.js';
	import { PREVIEW_TEXT, randomSeeds } from './preset.js';

	let {
		seed,
		params,
		onpick
	}: {
		seed: number | null;
		/** Everything but the seed, from the form as it stands. */
		params: () => SpeechParams;
		onpick: (seed: number | null) => void;
	} = $props();

	let text = $state(PREVIEW_TEXT);
	let samples = $state<{ seed: number; url: string }[]>([]);
	let busy = $state(false);
	let error = $state('');

	function clear() {
		for (const s of samples) URL.revokeObjectURL(s.url);
		samples = [];
	}
	onDestroy(clear);

	async function generate() {
		busy = true;
		error = '';
		clear();
		const seeds = randomSeeds();
		try {
			const base = params();
			const out = await Promise.all(
				seeds.map((s) => renderSpeechSample(text.trim(), { ...base, seed: s }))
			);
			samples = out.map((o, i) => ({ seed: seeds[i], url: URL.createObjectURL(o.blob) }));
		} catch (e) {
			error = errorText(e, 'Could not make the samples.');
		} finally {
			busy = false;
		}
	}
</script>

<fieldset class="seeds">
	<legend>Pick a steady take</legend>
	<p class="help">
		The same seed reads the same way every time. Hear three and keep the one you like.
	</p>
	<textarea class="input" rows="2" aria-label="Sample text" maxlength="4000" bind:value={text}
	></textarea>
	<div class="row">
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={busy || !text.trim()}
			onclick={generate}
		>
			{busy ? 'Making samples…' : 'Make 3 samples'}
		</button>
		{#if seed != null}
			<span class="muted small">Using seed {seed}</span>
			<button type="button" class="btn btn-quiet btn-sm" onclick={() => onpick(null)}>Clear</button>
		{/if}
	</div>
	{#if error}<p class="err" role="alert">{error}</p>{/if}
	{#each samples as s (s.seed)}
		<div class="sample">
			<audio controls preload="auto" src={s.url}></audio>
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={seed === s.seed}
				onclick={() => onpick(s.seed)}
			>
				{seed === s.seed ? 'Picked' : `Use seed ${s.seed}`}
			</button>
		</div>
	{/each}
</fieldset>

<style>
	.seeds {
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
	.row,
	.sample {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	audio {
		flex: 1 1 220px;
		max-width: 100%;
		height: 36px;
	}
	.help,
	.small {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
