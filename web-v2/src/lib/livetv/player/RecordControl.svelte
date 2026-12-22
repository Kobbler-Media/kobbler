<script lang="ts">
	let {
		recording,
		busy,
		title,
		onclick
	}: { recording: boolean; busy: boolean; title: string; onclick: () => void } = $props();
</script>

<button
	class={['btn btn-sm rec', { on: recording }]}
	aria-pressed={recording}
	disabled={busy || recording}
	aria-label={recording ? 'Recording' : 'Record'}
	title={recording ? 'Recording' : title}
	{onclick}
>
	<span class="rec-dot" aria-hidden="true"></span><span class="rec-text">
		{recording ? 'Recording' : 'Record'}
	</span>
</button>

<style>
	.rec {
		gap: 8px;
		margin-right: 4px;
		background: color-mix(in srgb, var(--text-hi) 14%, transparent);
	}
	.rec-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--err);
		flex: none;
	}
	.on {
		color: var(--err);
	}
	.rec:disabled {
		opacity: 1;
		cursor: default;
	}
	@media (max-width: 700px) {
		.rec-text {
			display: none;
		}
		.rec {
			width: 44px;
			padding: 0;
			justify-content: center;
		}
	}
</style>
