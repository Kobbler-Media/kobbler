<script lang="ts" generics="T extends string | number">
	/** A few short choices side by side, or two by two. */
	let {
		label,
		options,
		value,
		square = false,
		onpick
	}: {
		label: string;
		options: { value: T; label: string }[];
		value: T;
		square?: boolean;
		onpick: (v: T) => void;
	} = $props();
</script>

<div class={['segments', { square }]} role="group" aria-label={label}>
	{#each options as o (o.value)}
		<button aria-pressed={o.value === value} onclick={() => onpick(o.value)}>{o.label}</button>
	{/each}
</div>

<style>
	.segments {
		display: flex;
		gap: 4px;
	}
	.square {
		display: grid;
		grid-template-columns: 1fr 1fr;
	}
	button {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.14);
		font-size: 14.5px;
		font-weight: 600;
		text-align: center;
	}
	button:hover {
		background: rgb(255 255 255 / 0.22);
	}
	[aria-pressed='true'],
	[aria-pressed='true']:hover {
		background: var(--text-hi);
		color: #1b1812;
	}
</style>
