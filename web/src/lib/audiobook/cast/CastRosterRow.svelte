<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { speakerHue } from './castCharacter.js';
	import { initials, voiceLabel } from './castRoster.js';

	interface Props {
		character: BookCastCharacter;
		/** Lines of the biggest part, for the bar. */
		most: number;
		selecting: boolean;
		selected: boolean;
		active: boolean;
		onTap: (e: MouseEvent) => void;
	}

	let { character: c, most, selecting, selected, active, onTap }: Props = $props();

	const aka = $derived(
		c.aliases.length > 0
			? `Also ${c.aliases.join(', ')}`
			: c.first_chapter !== null
				? `First speaks in chapter ${c.first_chapter + 1}`
				: 'No lines yet'
	);
	const voice = $derived(voiceLabel(c));
</script>

<button
	type="button"
	class={['row', { on: selecting && selected, active: !selecting && active }]}
	aria-pressed={selecting ? selected : active}
	style:--hue={speakerHue(c.id)}
	onclick={onTap}
>
	{#if selecting}
		<span class={['check', { checked: selected }]} aria-hidden="true">
			{#if selected}<Check size={14} strokeWidth={3.5} />{/if}
		</span>
	{/if}
	<span class="avatar" aria-hidden="true">{initials(c.name)}</span>
	<span class="who">
		<span class="name">{c.name}</span>
		<span class="aka">{aka}</span>
	</span>
	<span class={['voice', { quiet: c.generic || c.pooled }]}>{voice}</span>
	<span class="lines">
		<span class="n">
			{c.line_count === 1 ? '1 line' : `${c.line_count.toLocaleString()} lines`}
		</span>
		<span class={['vshort', { quiet: c.generic || c.pooled }]}>{voice}</span>
		<span class="track" aria-hidden="true">
			<span style:width="{Math.max(2, Math.round((c.line_count / Math.max(most, 1)) * 100))}%"
			></span>
		</span>
	</span>
</button>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 58px;
		padding: 8px 14px;
		border-top: 1px solid var(--line-soft);
		text-align: left;
	}
	.row:hover {
		background: var(--elev2);
	}
	.row.active,
	.row.on {
		background: var(--elev2);
	}
	.check {
		display: grid;
		place-items: center;
		flex: none;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		border: 2px solid var(--text-xlo);
		color: var(--on-action);
	}
	.check.checked {
		background: var(--action);
		border-color: var(--action);
	}
	.avatar {
		display: grid;
		place-items: center;
		flex: none;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: color-mix(in srgb, hsl(var(--hue) 70% 55%) 33%, transparent);
		border: 1.5px solid hsl(var(--hue) 70% 55%);
		font-family: var(--font-display);
		font-size: var(--fs-sm);
		font-weight: 700;
	}
	.who {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1;
		min-width: 0;
	}
	.name,
	.aka,
	.voice {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		font-weight: 600;
	}
	.aka {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.voice {
		flex: none;
		width: 170px;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.voice.quiet {
		color: var(--text-lo);
	}
	.lines {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 5px;
		flex: none;
		width: 120px;
	}
	.n {
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.vshort {
		display: none;
		max-width: 140px;
		font-size: var(--fs-sm);
		color: var(--text-md);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.vshort.quiet {
		color: var(--text-lo);
	}
	.track {
		display: flex;
		justify-content: flex-end;
		width: 100%;
		height: 4px;
		border-radius: 2px;
		background: var(--elev2);
	}
	.track span {
		height: 100%;
		border-radius: 2px;
		background: hsl(var(--hue) 70% 55%);
	}
	@media (max-width: 700px) {
		.row {
			min-height: 60px;
			padding: 8px 16px;
		}
		.lines {
			width: auto;
			gap: 2px;
		}
		.track {
			display: none;
		}
		.voice {
			display: none;
		}
		.vshort {
			display: block;
		}
	}
</style>
