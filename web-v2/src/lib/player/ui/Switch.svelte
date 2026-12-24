<script lang="ts">
	let {
		label,
		detail = '',
		on,
		onclick
	}: { label: string; detail?: string; on: boolean; onclick: () => void } = $props();
</script>

<button role="switch" aria-checked={on} {onclick}>
	<span>
		{label}{#if detail}<small>{detail}</small>{/if}
	</span>
	<i></i>
</button>

<style>
	button {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 48px;
		padding: 4px 12px;
		border-radius: 10px;
		font-weight: 500;
		line-height: 1.25;
		text-align: left;
	}
	button:hover {
		background: rgb(255 255 255 / 0.1);
	}
	span {
		flex: 1;
	}
	small {
		display: block;
		color: var(--text-lo);
		font-size: 13px;
	}
	i {
		position: relative;
		flex: none;
		width: 44px;
		height: 26px;
		border-radius: var(--pill);
		background: #6a6152;
	}
	i::after {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--text-hi);
		content: '';
	}
	[aria-checked='true'] i {
		background: var(--action);
	}
	[aria-checked='true'] i::after {
		left: 21px;
		background: var(--on-action);
	}
</style>
