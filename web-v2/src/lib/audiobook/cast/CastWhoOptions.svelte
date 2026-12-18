<script lang="ts">
	import type { AnswerOption } from './castTriage.js';

	interface Props {
		options: AnswerOption[];
		/** The line's speaker now, to mark it. */
		current?: string | null;
		/** Show the number key on each, for the triage. */
		keys?: boolean;
		disabled?: boolean;
		onPick: (o: AnswerOption) => void;
	}

	let { options, current, keys = false, disabled = false, onPick }: Props = $props();
</script>

<div class="options">
	{#each options as o (o.key)}
		<button
			type="button"
			class="opt"
			class:best={o.best}
			class:on={current !== undefined && current === o.character_id}
			aria-pressed={current !== undefined ? current === o.character_id : undefined}
			aria-keyshortcuts={keys ? o.key : undefined}
			{disabled}
			onclick={() => onPick(o)}
		>
			{#if keys}<span class="key" aria-hidden="true">{o.key}</span>{/if}
			<span class="dot" class:none={o.hue === null} style:--hue={o.hue}></span>
			<span class="text">
				<span class="name">{o.name}</span>
				{#if o.reason}<span class="why">{o.reason}</span>{/if}
			</span>
			{#if o.best}<span class="guess">Best guess</span>{/if}
		</button>
	{/each}
</div>

<style>
	.options {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.opt {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 14px 8px 8px;
		border-radius: var(--r3);
		border: 1px solid var(--line-soft);
		background: var(--elev2);
		text-align: left;
	}
	.opt:not(:has(.key)) {
		padding-left: 14px;
	}
	.opt:hover:not(:disabled) {
		border-color: var(--line);
		background: var(--elev3);
	}
	.opt.best {
		border-color: color-mix(in srgb, var(--action) 55%, var(--line-soft));
	}
	.opt.on {
		background: var(--elev3);
		border-color: var(--text-lo);
	}
	.opt:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.key {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: var(--r1);
		background: var(--elev3);
		color: var(--text-md);
		font-weight: 700;
		font-size: var(--fs-sm);
	}
	.dot {
		flex: none;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.dot.none {
		background: var(--text-lo);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1;
		min-width: 0;
	}
	.name {
		font-weight: 600;
	}
	.why {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.guess {
		flex: none;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--action);
	}
	@media (hover: none) {
		.key {
			display: none;
		}
		.opt {
			padding-left: 14px;
		}
	}
</style>
