<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Circle from '@lucide/svelte/icons/circle';
	import { voiceGroup, voiceNote, type VoiceStep } from './castReview.js';

	let { steps, at, onSelect }: { steps: VoiceStep[]; at: number; onSelect: (i: number) => void } =
		$props();
</script>

<nav class="rail" aria-label="Voices">
	{#each steps as s, i (s.key)}
		{#if i === 0 || voiceGroup(steps[i - 1]) !== voiceGroup(s)}
			<p class="group">{voiceGroup(s)}</p>
		{/if}
		<button
			type="button"
			class="item"
			class:active={i === at}
			class:approved={s.approved}
			aria-current={i === at ? 'true' : undefined}
			onclick={() => onSelect(i)}
		>
			{#if s.approved}<CircleCheck size={16} />{:else}<Circle size={16} />{/if}
			<span class="label">
				<span class="name">{s.character.name}</span>
				{#if voiceNote(s)}<span class="note">{voiceNote(s)}</span>{/if}
			</span>
		</button>
	{/each}
</nav>

<style>
	.rail {
		display: flex;
		flex-direction: column;
		gap: 2px;
		position: sticky;
		top: calc(var(--topbar-h) + 8px);
		max-height: calc(100dvh - var(--topbar-h) - 24px);
		overflow-y: auto;
	}
	.group {
		margin: 12px 0 4px;
		font-size: var(--fs-xs);
		font-weight: 650;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--text-lo);
	}
	.group:first-child {
		margin-top: 0;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 6px 10px;
		border-radius: var(--r2);
		font-size: var(--fs-sm);
		text-align: left;
		color: var(--text-md);
	}
	.item :global(svg) {
		flex: none;
		color: var(--text-lo);
	}
	.item:hover {
		background: var(--elev1);
		color: var(--text-hi);
	}
	.item.active {
		background: var(--elev2);
		color: var(--text-hi);
		font-weight: 650;
	}
	.item.approved :global(svg) {
		color: var(--ok);
	}
	.label {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.3;
	}
	/* Whole words wrap onto a second line; only a single word too long for the rail breaks. */
	.name {
		overflow-wrap: break-word;
		hyphens: auto;
	}
	.note {
		font-size: var(--fs-xs);
		font-weight: 400;
		color: var(--text-lo);
	}
	@media (max-width: 860px) {
		.rail {
			display: none;
		}
	}
</style>
