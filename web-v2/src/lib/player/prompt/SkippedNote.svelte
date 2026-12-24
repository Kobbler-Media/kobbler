<script lang="ts">
	let { text, onback }: { text: string; onback: () => void } = $props();
</script>

<div class="note" role="status"><span>{text}</span><button onclick={onback}>Go back</button></div>

<style>
	.note {
		display: flex;
		align-items: center;
		gap: 14px;
		padding-left: 20px;
		border-radius: var(--pill);
		background: var(--elev1);
		font-weight: 600;
		white-space: nowrap;
	}
	button {
		min-height: 48px;
		padding: 0 20px;
		border-radius: var(--pill);
		background: var(--elev3);
		font-weight: 600;
	}
</style>
