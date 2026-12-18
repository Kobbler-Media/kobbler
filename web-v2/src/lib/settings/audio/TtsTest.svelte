<script lang="ts">
	import { onDestroy } from 'svelte';
	import { FaTranscript, parseKobblerNdjson, SettingRow } from '@koblibs/ui';
	import { streamSpeech, type SystemConfig } from '#lib/api/settings.js';
	import { SpeechTest } from './speech.svelte.js';
	import { SAMPLE_SENTENCE } from './tts.js';

	let { config }: { config: SystemConfig } = $props();

	let text = $state(SAMPLE_SENTENCE);
	const test = new SpeechTest();
	onDestroy(() => test.stop());

	const help = $derived(
		config.tts_enabled
			? 'Reads the sentence with the saved voice and variation.'
			: 'Turn on read aloud and save before testing.'
	);

	function play() {
		const sentence = text.trim() || SAMPLE_SENTENCE;
		void test.play(sentence, async (signal) => {
			const body = await streamSpeech(
				sentence,
				{
					voice: config.tts_default_voice ?? undefined,
					temperature: config.tts_default_temperature ?? undefined
				},
				signal
			);
			return parseKobblerNdjson(body, { text: sentence });
		});
	}
</script>

<SettingRow label="Test read aloud" {help} error={test.error} forId="tts-test-text" stack>
	<textarea id="tts-test-text" class="input" rows="2" maxlength="4000" bind:value={text}></textarea>
	{#if test.busy}
		<button class="btn btn-quiet btn-sm" onclick={() => test.stop()}>
			{test.loading ? 'Starting…' : 'Stop'}
		</button>
	{:else}
		<button class="btn btn-quiet btn-sm" disabled={!config.tts_enabled} onclick={play}>Play</button>
	{/if}
	{#if test.fa && test.fa.activeWordIndex >= 0}
		<div class="words">
			<FaTranscript
				text={text.trim() || SAMPLE_SENTENCE}
				activeWordIndex={test.fa.activeWordIndex}
			/>
		</div>
	{/if}
</SettingRow>

<style>
	textarea {
		min-height: 64px;
	}
	.words {
		width: 100%;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
</style>
