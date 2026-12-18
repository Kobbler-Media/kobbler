<script lang="ts">
	let {
		recording,
		busy = false,
		onclick,
		small = false
	}: { recording: boolean; busy?: boolean; onclick: () => void; small?: boolean } = $props();
</script>

<button
	class="btn btn-quiet rec"
	class:btn-sm={small}
	class:on={recording}
	disabled={busy}
	aria-pressed={recording}
	{onclick}
>
	<span class="dot" aria-hidden="true"></span>
	{busy ? 'Working' : recording ? 'Cancel recording' : 'Record'}
</button>

<style>
	.dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		border: 2px solid var(--err);
		background: transparent;
		flex: none;
	}
	.on .dot {
		background: var(--err);
	}
</style>
