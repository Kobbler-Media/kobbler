<script lang="ts">
	import { SPEAKERS, type PresetForm } from './preset.js';
	import SliderField from './SliderField.svelte';

	let { form = $bindable() }: { form: PresetForm } = $props();
</script>

<fieldset class="knobs">
	<legend>Engine tuning</legend>
	<div class="field">
		<label for="vp-speaker">Narrator</label>
		<select id="vp-speaker" class="select" bind:value={form.speaker}>
			<option value="">Engine default</option>
			{#each SPEAKERS as s (s)}<option value={s}>{s}</option>{/each}
		</select>
		<p class="help">Built-in narrator. Cloning a clip gives a steadier voice.</p>
	</div>
	<SliderField
		id="vp-top-p"
		label="Top-p sampling"
		field="top_p"
		value={form.topP}
		min={0.1}
		max={1}
		step={0.05}
		fallback={0.95}
		onchange={(v) => (form.topP = v)}
	/>
	<SliderField
		id="vp-top-k"
		label="Top-k sampling"
		field="top_k"
		value={form.topK}
		min={1}
		max={200}
		step={1}
		fallback={50}
		digits={0}
		onchange={(v) => (form.topK = v)}
	/>
	<SliderField
		id="vp-rep"
		label="Repetition penalty"
		field="repetition_penalty"
		value={form.repetitionPenalty}
		min={1}
		max={2}
		step={0.05}
		fallback={1.1}
		onchange={(v) => (form.repetitionPenalty = v)}
	/>
	<SliderField
		id="vp-frames"
		label="Longest sentence"
		help="In 12.5 Hz frames. Longer sentences are cut off."
		field="max_new_frames"
		value={form.maxNewFrames}
		min={256}
		max={8192}
		step={64}
		fallback={2048}
		digits={0}
		onchange={(v) => (form.maxNewFrames = v)}
	/>
</fieldset>

<style>
	.knobs {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 12px 14px 14px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
	}
	legend {
		padding: 0 6px;
		font-weight: 600;
		color: var(--text-md);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	label {
		font-weight: 600;
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
</style>
