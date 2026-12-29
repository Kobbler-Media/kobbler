<script lang="ts">
	import AudiobookClip from './AudiobookClip.svelte';
	import type { AudiobookSelection, ClipSource } from './preset.js';

	let {
		source = $bindable(),
		instructions = $bindable(),
		file = $bindable(),
		isBreeze,
		hasClip,
		onaudiobook
	}: {
		source: ClipSource;
		instructions: string;
		file: File | null;
		isBreeze: boolean;
		hasClip: boolean;
		onaudiobook: (sel: AudiobookSelection | null) => void;
	} = $props();

	const tabs = $derived<{ value: ClipSource; label: string }[]>([
		{ value: 'file', label: 'Upload a clip' },
		{ value: 'audiobook', label: 'From an audiobook' },
		...(isBreeze ? [{ value: 'description' as const, label: 'Describe it' }] : [])
	]);
</script>

<fieldset class="clip">
	<legend>{hasClip ? 'Replace the voice clip' : 'Clone a voice'}</legend>
	<div class="tabs" role="radiogroup" aria-label="Voice source">
		{#each tabs as t (t.value)}
			<label class={['tab', { on: source === t.value }]}>
				<input type="radio" name="vp-source" value={t.value} bind:group={source} />
				{t.label}
			</label>
		{/each}
	</div>
	{#if source === 'file'}
		<input
			class="file"
			type="file"
			accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.opus,.webm"
			aria-label="Voice clip"
			onchange={(e) => (file = e.currentTarget.files?.[0] ?? null)}
		/>
		<p class="help">A few seconds of one person talking clearly. Up to 10 MB.</p>
	{:else if source === 'audiobook'}
		<AudiobookClip maxSeconds={isBreeze ? 10 : 30} onchange={onaudiobook} />
	{:else}
		<textarea
			class="input"
			rows="3"
			aria-label="Voice description"
			placeholder="A warm, friendly young woman with a gentle American accent."
			bind:value={instructions}></textarea>
		<p class="help">Describe the voice in plain words. No clip needed.</p>
	{/if}
</fieldset>

<style>
	.clip {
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
	.tabs {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.tab {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		padding: 0 14px;
		border-radius: var(--pill);
		background: var(--elev2);
		font-size: var(--fs-sm);
		font-weight: 600;
		cursor: pointer;
	}
	.tab.on {
		background: var(--action);
		color: var(--on-action);
	}
	.tab:has(input:focus-visible) {
		outline: 2px solid var(--action);
		outline-offset: 2px;
	}
	.tab input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.file {
		max-width: 100%;
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
</style>
