<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import {
		deleteVoiceClip,
		deleteVoicePreset,
		setActivePreset,
		transcribePresetClip,
		updateVoicePreset,
		type TtsVoice,
		type UserVoicePreset
	} from '#lib/api/voices.js';
	import { toasts, Confirm, Menu, advanced } from '@koblibs/ui';
	import { needsTranscript, presetSummary } from './preset.js';

	let {
		preset,
		active,
		voices,
		isBreeze,
		onedit
	}: {
		preset: UserVoicePreset;
		active: boolean;
		voices: TtsVoice[];
		isBreeze: boolean;
		onedit: () => void;
	} = $props();

	let menuOpen = $state(false);
	let busy = $state(false);
	let asking = $state<'delete' | 'clip' | null>(null);

	async function act(fn: () => Promise<unknown>, done: string, failed: string) {
		busy = true;
		try {
			await fn();
			await invalidateAll();
			toasts.show(done);
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = false;
		}
	}

	const toggleActive = () =>
		act(
			() => setActivePreset(active ? null : preset.id),
			active ? 'Read aloud uses the default voice again' : `Read aloud now uses ${preset.name}`,
			'Could not change the voice in use'
		);

	const transcribe = () =>
		act(
			async () => {
				const { text } = await transcribePresetClip(preset.id);
				if (!text.trim()) throw new Error('The clip had no speech the service could hear.');
				await updateVoicePreset(preset.id, { ref_text: text });
			},
			'Clip transcribed',
			'Could not transcribe the clip'
		);
</script>

<div class="row" class:active>
	<div class="text">
		<div class="name">
			<span>{preset.name}</span>
			{#if active}<span class="pill">In use</span>{/if}
		</div>
		<p class="sum">{presetSummary(preset, voices, advanced.on)}</p>
		{#if needsTranscript(preset, isBreeze)}
			<p class="hint">Transcribing its clip makes this voice sound closer to the original.</p>
		{/if}
		{#if advanced.on}<code class="key">{preset.id}</code>{/if}
	</div>
	<div class="actions">
		{#if needsTranscript(preset, isBreeze)}
			<button class="btn btn-quiet btn-sm" disabled={busy} onclick={transcribe}>
				Transcribe clip
			</button>
		{:else}
			<button class="btn btn-quiet btn-sm" disabled={busy} onclick={toggleActive}>
				{active ? 'Stop using' : 'Use'}
			</button>
		{/if}
		<div class="more">
			<button
				class="icon-btn"
				aria-label="More for {preset.name}"
				aria-haspopup="menu"
				aria-expanded={menuOpen}
				disabled={busy}
				onclick={() => (menuOpen = !menuOpen)}
			>
				<Ellipsis size={20} />
			</button>
			<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="Voice preset actions">
				{#if needsTranscript(preset, isBreeze)}
					<button role="menuitem" onclick={toggleActive}>
						{active ? 'Stop using for read aloud' : 'Use for read aloud'}
					</button>
				{/if}
				<button role="menuitem" onclick={onedit}>Edit and listen…</button>
				{#if preset.clip_filename}
					{#if isBreeze && !needsTranscript(preset, isBreeze)}
						<button role="menuitem" onclick={transcribe}>Transcribe clip again</button>
					{/if}
					<button role="menuitem" onclick={() => (asking = 'clip')}>Remove clip…</button>
				{/if}
				<hr />
				<button role="menuitem" class="danger" onclick={() => (asking = 'delete')}>Delete…</button>
			</Menu>
		</div>
	</div>
</div>

{#if asking === 'delete'}
	<Confirm
		title="Delete {preset.name}?"
		message={active
			? 'Read aloud goes back to the default voice. Its clip is deleted too.'
			: 'Its settings and voice clip are deleted.'}
		onCancel={() => (asking = null)}
		onConfirm={async () => {
			await deleteVoicePreset(preset.id);
			asking = null;
			await invalidateAll();
			toasts.show('Voice preset deleted');
		}}
	/>
{:else if asking === 'clip'}
	<Confirm
		title="Remove the voice clip?"
		message="{preset.name} goes back to its built-in voice. The clip file is deleted."
		confirmLabel="Remove"
		onCancel={() => (asking = null)}
		onConfirm={async () => {
			await deleteVoiceClip(preset.id);
			asking = null;
			await invalidateAll();
			toasts.show('Voice clip removed');
		}}
	/>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px 16px;
		min-height: 48px;
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
	}
	.row:first-child {
		border-top: 0;
	}
	.text {
		flex: 1;
		min-width: 0;
	}
	.name {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.pill {
		flex: none;
		padding: 2px 10px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--ok) 20%, transparent);
		color: var(--ok);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.sum,
	.hint {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		margin-top: 2px;
	}
	.hint {
		color: var(--warn);
	}
	.key {
		display: inline-block;
		margin-top: 4px;
		font-size: var(--fs-xs);
		color: var(--text-xlo);
	}
	.actions {
		flex: none;
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.more {
		position: relative;
	}
</style>
