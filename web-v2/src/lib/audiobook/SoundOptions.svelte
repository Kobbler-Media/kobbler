<script lang="ts">
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import { bookCast } from '#lib/cast/bookCast.js';
	import { audio } from '#lib/state/audio.svelte.js';

	const toggles = $derived([
		{
			id: 'silence',
			label: 'Skip silences',
			help: 'Speeds through long pauses',
			on: audio.prefs.skipSilence,
			set: (v: boolean) => audio.setSkipSilence(v)
		},
		{
			id: 'level',
			label: 'Even out volume',
			help: 'Brings quiet and loud books to one level',
			on: audio.prefs.normalize,
			set: (v: boolean) => audio.setNormalize(v)
		},
		{
			id: 'night',
			label: 'Night mode',
			help: 'Softens loud peaks',
			on: audio.prefs.nightMode,
			set: (v: boolean) => audio.setNightMode(v)
		}
	]);
</script>

<section class="sound" aria-label="Sound">
	{#if bookCast.active}
		<p class="muted">These only change the sound on this device, not while casting.</p>
	{/if}
	<div class="vol">
		<button
			class="icon-btn"
			aria-label={audio.volume === 0 ? 'Unmute' : 'Mute'}
			onclick={() => audio.setVolume(audio.volume === 0 ? 1 : 0)}
		>
			{#if audio.volume === 0}<VolumeX size={20} />{:else}<Volume2 size={20} />{/if}
		</button>
		<input
			type="range"
			min="0"
			max="1"
			step="0.05"
			value={audio.volume}
			aria-label="Volume"
			oninput={(e) => audio.setVolume(Number(e.currentTarget.value))}
		/>
	</div>
	{#each toggles as t (t.id)}
		<label class="row">
			<span class="what"><span>{t.label}</span><span class="muted">{t.help}</span></span>
			<input
				type="checkbox"
				role="switch"
				checked={t.on}
				onchange={(e) => t.set(e.currentTarget.checked)}
			/>
		</label>
	{/each}
	{#if audio.sleep === 'idle'}
		<label class="row">
			<span class="what">
				<span>Sleep after idle minutes</span><span class="muted">
					Pauses when you haven't touched anything for this long
				</span>
			</span>
			<input
				class="input mins"
				type="number"
				min="1"
				max="120"
				value={audio.prefs.idleMinutes}
				onchange={(e) => audio.setIdleMinutes(Number(e.currentTarget.value) || 10)}
			/>
		</label>
	{/if}
</section>

<style>
	.sound {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.vol {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.vol input {
		flex: 1;
		accent-color: var(--action);
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 52px;
		cursor: pointer;
	}
	.what {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.what .muted {
		font-size: var(--fs-xs);
	}
	input[type='checkbox'] {
		width: 40px;
		height: 22px;
		accent-color: var(--action);
		flex: none;
	}
	.mins {
		width: 84px;
		flex: none;
	}
</style>
