<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	const open = $derived(ui.panel === 'jobs');
	const n = $derived(status.runningJobs);
</script>

<!-- Stays while the panel is open, so the last job finishing doesn't take the panel with it. -->
{#if auth.canManage && (n || open)}
	<div class="jobs">
		<button
			class="icon-btn ringed"
			class:busy={n > 0}
			aria-haspopup="dialog"
			aria-expanded={open}
			aria-label="{n} {n === 1 ? 'job' : 'jobs'} running or waiting"
			onclick={() => ui.togglePanel('jobs')}
		>
			<LoaderCircle size={20} />
		</button>
		{#if open}
			{#await import('./jobs/JobsPanel.svelte') then { default: JobsPanel }}
				<JobsPanel onclose={() => ui.closePanel()} />
			{/await}
		{/if}
	</div>
{/if}

<style>
	.jobs {
		position: relative;
	}
	.busy {
		color: var(--acc-down);
	}
	.busy :global(svg) {
		animation: turn 2.4s linear infinite;
	}
	@keyframes turn {
		to {
			transform: rotate(1turn);
		}
	}
	/* The app-wide rule only shortens animations, which would make an endless one flicker. */
	@media (prefers-reduced-motion: reduce) {
		.busy :global(svg) {
			animation: none;
		}
	}
</style>
