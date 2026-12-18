<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Check from '@lucide/svelte/icons/check';
	import type { CastLineSpeaker } from '#lib/api/cast.js';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { Menu } from '@koblibs/ui';
	import { speakerHue } from './castCharacter.js';
	import { speakerLabel, speakerOptions } from './castSpeakers.js';

	interface Props {
		value: CastLineSpeaker;
		speakers: BookCastCharacter[];
		disabled: boolean;
		/** Sits inline in running text, so it is a small chip rather than a field. */
		compact?: boolean;
		onPick: (to: CastLineSpeaker) => void;
	}

	let { value, speakers, disabled, compact = false, onPick }: Props = $props();

	// Past this many names, typing beats scrolling.
	const FILTER_FROM = 8;

	let open = $state(false);
	let query = $state('');
	let filter = $state<HTMLInputElement>();

	const byId = $derived(new Map(speakers.map((c) => [c.id, c])));
	const options = $derived(speakerOptions(speakers, query));
	const label = $derived(speakerLabel(value, byId));
	const hue = $derived(
		value && value !== 'not_speech' && byId.has(value) ? speakerHue(value) : null
	);

	$effect(() => {
		if (!open) {
			query = '';
			return;
		}
		// After Menu has focused its first item, so the filter wins.
		queueMicrotask(() => filter?.focus());
	});

	function pick(to: CastLineSpeaker) {
		if (to !== value) onPick(to);
	}
</script>

<span class="anchor">
	<button
		type="button"
		class="speaker"
		class:compact
		class:unset={value === null || value === ''}
		style:--hue={hue}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label="Speaker: {label}"
		{disabled}
		onclick={() => (open = !open)}
	>
		{#if hue !== null}<span class="dot"></span>{/if}
		<span class="name">{label}</span>
		<ChevronDown size={compact ? 14 : 16} />
	</button>
	<Menu {open} onClose={() => (open = false)} label="Who says this" align="start" width="260px">
		{#if speakers.length >= FILTER_FROM}
			<input
				bind:this={filter}
				class="input filter"
				type="search"
				placeholder="Find a character…"
				aria-label="Find a character"
				bind:value={query}
				onkeydown={(e) => {
					if (e.key === 'Enter' && options.length > 2) {
						e.preventDefault();
						pick(options[2].value);
						open = false;
					}
				}}
			/>
		{/if}
		<div class="options">
			{#each options as o, i (o.value ?? 'narration')}
				{#if i === 2}<hr />{/if}
				<button type="button" role="menuitem" style:--hue={o.hue} onclick={() => pick(o.value)}>
					{#if o.hue !== null}<span class="dot"></span>{:else}<span class="dot none"></span>{/if}
					<span class="opt">{o.label}</span>
					{#if (o.value ?? '') === (value ?? '')}<Check size={16} />{/if}
				</button>
			{/each}
			{#if options.length === 2 && query}<p class="menu-label">Nobody called “{query}”.</p>{/if}
		</div>
	</Menu>
</span>

<style>
	.anchor {
		position: relative;
		display: inline-block;
	}
	.speaker {
		--hue: 0;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--hit);
		max-width: 220px;
		padding: 0 10px 0 12px;
		border-radius: var(--r2);
		border: 1px solid var(--line);
		background: var(--elev2);
		font-size: var(--fs-sm);
		color: var(--text-hi);
	}
	.speaker:not(:disabled):hover {
		border-color: var(--action);
	}
	.speaker.compact {
		min-height: 28px;
		max-width: 180px;
		margin-left: 4px;
		padding: 0 6px 0 8px;
		border-radius: var(--pill);
		font-family: var(--font);
		font-size: var(--fs-xs);
		line-height: 1;
		vertical-align: 2px;
		color: var(--text-md);
	}
	.speaker.unset {
		color: var(--text-lo);
	}
	.name,
	.opt {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.opt {
		flex: 1;
	}
	.dot {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.dot.none {
		background: none;
		border: 1px dashed var(--line);
	}
	.filter {
		width: 100%;
		margin-bottom: 6px;
	}
	.options {
		max-height: min(50vh, 360px);
		overflow-y: auto;
		font-family: var(--font);
		line-height: 1.3;
	}
	.options :global([role='menuitem']) {
		font-size: var(--fs-sm);
	}
</style>
