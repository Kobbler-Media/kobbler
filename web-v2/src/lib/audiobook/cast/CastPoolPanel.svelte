<script lang="ts">
	import { getCastPool } from '#lib/api/cast.js';
	import type { BookCastPoolVoice } from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import { poolLabel, poolNote } from './castPool.js';

	interface Props {
		bookId: string;
		count: number;
		busy: boolean;
		onApply: (off: string[], before: string[]) => void;
		onCancel: () => void;
	}

	let { bookId, count, busy, onApply, onCancel }: Props = $props();

	let voices = $state<BookCastPoolVoice[]>([]);
	let off = $state<string[]>([]);
	let loaded = $state(false);

	const using = $derived(voices.length - off.length);

	$effect(() => {
		getCastPool(bookId)
			.then((r) => {
				voices = r.voices;
				off = r.voices.filter((v) => !v.on).map((v) => v.key);
			})
			.catch((e) => toasts.error('Could not load the background voices', e))
			.finally(() => (loaded = true));
	});

	function flip(key: string) {
		off = off.includes(key) ? off.filter((k) => k !== key) : [...off, key];
	}
</script>

<section class="pool" aria-label="Background voices">
	<h3>Background voices for {count} {count === 1 ? 'character' : 'characters'}</h3>
	<p class="note">
		Each one gets the closest voice by gender and age from this pool. Tap a voice to leave it out.
	</p>
	{#if !loaded}
		<p class="muted">Loading…</p>
	{:else}
		<div class="grid">
			{#each voices as v (v.key)}
				{const on = $derived(!off.includes(v.key))}
				<button
					type="button"
					class={['voice', { off: !on }]}
					aria-pressed={on}
					onclick={() => flip(v.key)}
				>
					<span class="dot" aria-hidden="true"></span>
					<span class="text">
						<span class="name">{poolLabel(v.gender, v.age)}</span>
						<span class="who">{poolNote(v)}</span>
					</span>
				</button>
			{/each}
		</div>
		<div class="acts">
			<button
				type="button"
				class="btn btn-primary"
				disabled={busy || using === 0}
				onclick={() =>
					onApply(
						off,
						voices.filter((v) => !v.on).map((v) => v.key)
					)}
			>
				Use these {using} voices
			</button>
			<button type="button" class="btn btn-ghost" onclick={onCancel}>Cancel</button>
		</div>
	{/if}
</section>

<style>
	.pool {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
	}
	.note {
		color: var(--text-md);
		line-height: 1.5;
	}
	.grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.voice {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 52px;
		padding: 6px 12px;
		border-radius: var(--r2);
		border: 1px solid var(--line);
		background: var(--elev2);
		text-align: left;
	}
	.voice.off {
		border-color: var(--line-soft);
		background: none;
		color: var(--text-xlo);
	}
	.dot {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--action);
	}
	.off .dot {
		background: none;
		border: 1.5px solid var(--text-xlo);
	}
	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.name {
		font-weight: 600;
	}
	.who {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.acts {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
</style>
