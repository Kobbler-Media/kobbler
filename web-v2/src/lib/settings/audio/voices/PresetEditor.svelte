<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import {
		Modal,
		parseKobblerNdjson,
		type FaEvent,
		toasts,
		Confirm,
		advanced,
		errorText
	} from '@koblibs/ui';
	import { ApiError } from '#lib/api/client.js';
	import {
		renderSpeechSample,
		streamSpeech,
		uploadPresetClip,
		type SpeechParams
	} from '#lib/api/settings.js';
	import {
		createPresetClipFromAudiobook,
		createVoicePreset,
		deleteVoiceClip,
		getVoiceClipUrl,
		transcribePresetClip,
		updateVoicePreset,
		type TtsStatus,
		type UserVoicePreset
	} from '#lib/api/voices.js';
	import { blobEvents } from '../speech.svelte.js';
	import ClipPicker from './ClipPicker.svelte';
	import {
		buildPayload,
		emptyForm,
		formFromPreset,
		nameError,
		testVoice,
		type AudiobookSelection
	} from './preset.js';
	import PreviewPanel from './PreviewPanel.svelte';
	import SeedAudition from './SeedAudition.svelte';
	import SliderField from './SliderField.svelte';
	import TuningKnobs from './TuningKnobs.svelte';

	let {
		preset,
		status,
		onClose
	}: { preset: UserVoicePreset | null; status: TtsStatus | null; onClose: () => void } = $props();

	const isBreeze = $derived(status?.engine === 'breeze');
	const cloning = $derived(status?.supports_emotion === true);
	const voices = $derived(status?.voices ?? []);

	let form = $state(untrack(() => (preset ? formFromPreset(preset) : emptyForm())));
	let file = $state<File | null>(null);
	let fromBook = $state<AudiobookSelection | null>(null);
	/** Set once a create went through, so a retry after a failed clip upload updates instead of duplicating. */
	let createdId = $state<string | null>(null);
	let saving = $state(false);
	let nameErr = $state('');
	let formErr = $state('');
	let speedNote = $state('');
	let transcribing = $state(false);
	let removingClip = $state(false);

	const presetId = $derived(preset?.id ?? createdId);
	const savedClip = $derived(!!preset?.clip_filename);
	const pendingClip = $derived(
		(form.source === 'file' && !!file) || (form.source === 'audiobook' && !!fromBook)
	);
	const hasClip = $derived(form.source !== 'description' && (savedClip || pendingClip));

	function noteSpeed(applied: number | undefined) {
		if (
			applied == null ||
			!Number.isFinite(applied) ||
			applied <= 0 ||
			Math.abs(applied - form.speed) < 1e-9
		)
			return;
		form.speed = applied;
		speedNote = `The engine cannot read at that speed, so it used ${applied}x.`;
	}

	async function* tapSpeed(src: AsyncIterable<FaEvent>): AsyncGenerator<FaEvent> {
		for await (const ev of src) {
			if (ev.type === 'paragraph') noteSpeed(ev.speed);
			yield ev;
		}
	}

	function sampleParams(): SpeechParams {
		const described = form.source === 'description';
		return {
			voice: described ? undefined : testVoice(form, presetId, savedClip),
			speed: form.speed,
			temperature: form.temperature ?? undefined,
			top_p: form.topP ?? undefined,
			top_k: form.topK ?? undefined,
			repetition_penalty: form.repetitionPenalty ?? undefined,
			seed: form.seed ?? undefined,
			instructions: described ? form.instructions.trim() || undefined : undefined,
			speaker: form.speaker.trim() || undefined,
			max_new_frames: form.maxNewFrames ?? undefined
		};
	}

	const previewBlocked = $derived.by(() => {
		if (isBreeze && form.source === 'description')
			return form.instructions.trim() ? '' : 'Describe the voice first.';
		return testVoice(form, presetId, savedClip) ? '' : 'Pick a voice, or save a clip first.';
	});

	async function openPreview(text: string, signal: AbortSignal): Promise<AsyncIterable<FaEvent>> {
		if (isBreeze && form.source === 'description') {
			const s = await renderSpeechSample(text, sampleParams(), signal);
			noteSpeed(s.speedApplied);
			return blobEvents(s.blob, text, s.speedApplied);
		}
		const body = await streamSpeech(
			text,
			{
				voice: testVoice(form, presetId, savedClip),
				temperature: form.temperature ?? undefined,
				speed: form.speed
			},
			signal
		);
		return tapSpeed(parseKobblerNdjson(body, { text }));
	}

	async function applyClip(id: string) {
		if (form.source === 'file' && file) await uploadPresetClip(id, file);
		else if (form.source === 'audiobook' && fromBook)
			await createPresetClipFromAudiobook(id, fromBook);
	}

	async function save() {
		nameErr = nameError(form.name);
		formErr = '';
		if (nameErr) return;
		saving = true;
		const payload = buildPayload(form, isBreeze);
		// BreezeTTS 2 clones better knowing what the clip says; fill it in for book clips.
		const autoTranscribe =
			isBreeze && form.source === 'audiobook' && !!fromBook && !payload.ref_text;
		try {
			let id = presetId;
			if (id) await updateVoicePreset(id, payload);
			else {
				id = (await createVoicePreset(payload)).id;
				createdId = id;
			}
			await applyClip(id);
			if (autoTranscribe) {
				try {
					const { text } = await transcribePresetClip(id);
					if (text.trim()) await updateVoicePreset(id, { ref_text: text });
				} catch (e) {
					toasts.error('Saved, but could not transcribe the clip', e);
				}
			}
			await invalidateAll();
			toasts.show(preset ? 'Voice preset saved' : 'Voice preset created');
			onClose();
		} catch (e) {
			if (e instanceof ApiError && e.status === 400) {
				if (/name/i.test(e.message)) nameErr = e.message;
				else formErr = e.message;
			} else {
				formErr = errorText(e, 'Could not save the preset.');
				toasts.error('Could not save the voice preset', e);
			}
			if (createdId) await invalidateAll();
		} finally {
			saving = false;
		}
	}

	async function transcribe() {
		if (!presetId) return;
		transcribing = true;
		try {
			form.refText = (await transcribePresetClip(presetId)).text;
			if (!form.refText.trim()) toasts.show('The clip had no speech the service could hear');
		} catch (e) {
			toasts.error('Could not transcribe the clip', e);
		} finally {
			transcribing = false;
		}
	}

	async function removeClip() {
		if (!preset) return;
		await deleteVoiceClip(preset.id);
		removingClip = false;
		await invalidateAll();
		toasts.show('Voice clip removed');
	}
</script>

<Modal title={preset ? 'Edit voice preset' : 'New voice preset'} width="640px" sheet {onClose}>
	<div class="form">
		<div class="field">
			<label for="vp-name">Name</label>
			<input
				id="vp-name"
				class="input"
				maxlength="100"
				placeholder="Bedtime stories"
				bind:value={form.name}
			/>
			{#if nameErr}<p class="err" role="alert">{nameErr}</p>{/if}
		</div>

		<div class="field">
			<label for="vp-voice">Voice</label>
			{#if voices.length}
				<select id="vp-voice" class="select" bind:value={form.voice} disabled={hasClip}>
					<option value="">Engine default</option>
					{#each voices as v (v.id)}<option value={v.id}>{v.name}</option>{/each}
					{#if form.voice && !voices.some((v) => v.id === form.voice)}<option value={form.voice}>
							{form.voice}
						</option>{/if}
				</select>
			{:else}
				<input
					id="vp-voice"
					class="input"
					placeholder="af_heart"
					bind:value={form.voice}
					disabled={hasClip}
				/>
			{/if}
			<p class="help">
				{hasClip
					? 'The voice clip is used instead of this voice.'
					: voices.length
						? 'A built-in voice of the speech engine.'
						: 'The speech engine listed no voices; type a voice name.'}
			</p>
			{#if advanced.on}<code class="key">voice</code>{/if}
		</div>

		<SliderField
			id="vp-speed"
			label="Speed"
			field="speed"
			value={form.speed}
			min={0.5}
			max={2}
			step={0.05}
			fallback={1}
			nullable={false}
			onchange={(v) => (form.speed = v ?? 1)}
		/>
		{#if speedNote}<p class="note" role="status">{speedNote}</p>{/if}

		{#if cloning}
			<SliderField
				id="vp-temp"
				label="Variation"
				help="Higher sounds less uniform."
				field="temperature"
				value={form.temperature}
				min={0}
				max={1.5}
				step={0.05}
				fallback={0.8}
				onchange={(v) => (form.temperature = v)}
			/>

			{#if preset?.clip_filename}
				<div class="field">
					<span class="lbl">Voice clip</span>
					<div class="clip">
						<audio controls preload="none" src={getVoiceClipUrl(preset.id)}></audio>
						<button
							type="button"
							class="btn btn-quiet btn-sm danger"
							onclick={() => (removingClip = true)}
						>
							Remove clip
						</button>
					</div>
					{#if advanced.on}<code class="key">{preset.clip_filename}</code>{/if}
				</div>
			{/if}

			<ClipPicker
				bind:source={form.source}
				bind:instructions={form.instructions}
				bind:file
				{isBreeze}
				hasClip={savedClip}
				onaudiobook={(s) => (fromBook = s)}
			/>

			{#if isBreeze && hasClip}
				<div class="field">
					<label for="vp-ref">What the clip says</label>
					<textarea
						id="vp-ref"
						class="input"
						rows="2"
						placeholder="The words spoken in the clip"
						bind:value={form.refText}></textarea>
					<div class="row">
						<button
							type="button"
							class="btn btn-quiet btn-sm"
							disabled={!savedClip || !presetId || transcribing}
							onclick={transcribe}
						>
							{transcribing ? 'Transcribing…' : 'Transcribe clip'}
						</button>
						<span class="help">
							{savedClip
								? 'Makes the clone sound closer.'
								: 'Save the preset first to transcribe its clip.'}
						</span>
					</div>
					{#if advanced.on}<code class="key">ref_text</code>{/if}
				</div>
			{/if}
		{/if}

		{#if isBreeze}
			<SeedAudition seed={form.seed} params={sampleParams} onpick={(s) => (form.seed = s)} />
			{#if advanced.on}<TuningKnobs bind:form />{/if}
		{/if}

		<PreviewPanel disabledReason={previewBlocked} open={openPreview} />
	</div>

	{#snippet footer()}
		{#if formErr}<p class="err grow" role="alert">{formErr}</p>{/if}
		<button class="btn btn-quiet" disabled={saving} onclick={onClose}>Cancel</button>
		<button class="btn btn-primary" disabled={saving} onclick={save}>
			{saving ? 'Saving…' : preset ? 'Save' : 'Create'}
		</button>
	{/snippet}
</Modal>

{#if removingClip && preset}
	<Confirm
		title="Remove the voice clip?"
		message="The preset goes back to its built-in voice. The clip file is deleted."
		confirmLabel="Remove"
		onCancel={() => (removingClip = false)}
		onConfirm={removeClip}
	/>
{/if}

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
		min-width: 0;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	label,
	.lbl {
		font-weight: 600;
	}
	.help,
	.note {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.note {
		color: var(--warn);
	}
	.key {
		font-size: var(--fs-xs);
		color: var(--text-xlo);
	}
	.clip,
	.row {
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
	.danger {
		color: var(--err);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
	.grow {
		margin-right: auto;
	}
</style>
