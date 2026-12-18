<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Lock from '@lucide/svelte/icons/lock';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { CastStep, View } from './castSteps.js';

	interface Props {
		steps: CastStep[];
		extras: { id: View; title: string }[];
		active: View;
		onSelect: (id: View) => void;
	}

	let { steps, extras, active, onSelect }: Props = $props();
</script>

<nav class="stepper" aria-label="Full cast steps">
	<ol>
		{#each steps as s (s.id)}
			<li>
				<button
					type="button"
					class="step {s.status}"
					class:active={active === s.id}
					aria-current={active === s.id ? 'step' : undefined}
					disabled={s.status === 'locked'}
					title={s.detail}
					onclick={() => onSelect(s.id)}
				>
					{#if s.status === 'done'}<Check size={16} aria-hidden="true" />
					{:else if s.status === 'working'}<LoaderCircle
							size={16}
							class="spin"
							aria-hidden="true"
						/>
					{:else if s.status === 'locked'}<Lock size={14} aria-hidden="true" />{/if}
					<span class="title">{s.title}</span>
					<span class="detail">{s.detail}</span>
				</button>
			</li>
		{/each}
	</ol>
	{#if extras.length}
		<span class="sep" aria-hidden="true"></span>
		{#each extras as x (x.id)}
			<button
				type="button"
				class="extra"
				class:active={active === x.id}
				aria-pressed={active === x.id}
				onclick={() => onSelect(x.id)}
			>
				{x.title}
			</button>
		{/each}
	{/if}
</nav>

<style>
	.stepper {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	ol {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.step,
	.extra {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		padding: 0 14px;
		border-radius: var(--pill);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-xlo);
	}
	.step.done,
	.step.working {
		background: var(--elev2);
		color: var(--text-md);
	}
	.step.todo {
		color: var(--text-md);
		box-shadow: inset 0 0 0 1px var(--line);
	}
	.step.active {
		background: var(--action);
		color: var(--on-action);
		box-shadow: none;
	}
	.step:not(:disabled):not(.active):hover,
	.extra:not(.active):hover {
		color: var(--text-hi);
		background: var(--elev3);
	}
	.step:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.detail {
		font-weight: 500;
		opacity: 0.8;
	}
	.sep {
		width: 1px;
		height: 24px;
		margin: 0 4px;
		background: var(--line-soft);
	}
	.extra {
		color: var(--text-md);
		box-shadow: inset 0 0 0 1px var(--line-soft);
	}
	.extra.active {
		background: var(--elev3);
		color: var(--text-hi);
		box-shadow: inset 0 0 0 1px var(--line);
	}
	.stepper :global(.spin) {
		animation: spin 1.6s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (max-width: 700px) {
		.detail,
		.sep {
			display: none;
		}
		.stepper {
			gap: 6px;
		}
		ol {
			gap: 6px;
		}
		.step,
		.extra {
			padding: 0 12px;
		}
	}
</style>
