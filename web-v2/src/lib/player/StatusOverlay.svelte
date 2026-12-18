<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	interface Props {
		art: string | null;
		/** Before the first frame: show the art behind the spinner. */
		starting: boolean;
		busy: boolean;
		note: string | null;
		error: string | null;
		backHref: string;
		onRetry: () => void;
	}

	let { art, starting, busy, note, error, backHref, onRetry }: Props = $props();

	// Keyboard and remote users land on the way out instead of somewhere in the control bar.
	const focusFirst = (el: HTMLElement) => el.focus({ preventScroll: true });
</script>

{#if starting && art}
	<img class="art" src={art} alt="" />
{/if}
{#if error}
	<div class="center error" role="alert">
		<p>{error}</p>
		<div class="actions">
			<button class="btn btn-primary" onclick={onRetry} {@attach focusFirst}>Try again</button>
			<a class="btn btn-ghost" href={backHref}>Go back</a>
		</div>
	</div>
{:else if busy}
	<div class="center" aria-live="polite">
		<span class="spin"><LoaderCircle size={44} /></span>
		{#if note}<p class="note">{note}</p>{/if}
		<span class="sr-only">Loading</span>
	</div>
{/if}

<style>
	.art {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		opacity: 0.35;
		pointer-events: none;
	}
	.center {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 12px;
		pointer-events: none;
		text-align: center;
		padding: 24px;
	}
	.error {
		z-index: 7;
		pointer-events: auto;
		background: color-mix(in srgb, var(--bg) 70%, transparent);
	}
	.error p {
		max-width: 520px;
		font-size: var(--fs-lg);
	}
	.actions {
		display: flex;
		gap: 10px;
	}
	.note {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.spin {
		display: grid;
		animation: spin 1s linear infinite;
		color: var(--text-hi);
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
