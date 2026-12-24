<script lang="ts" module>
	export interface MoreItem {
		label: string;
		/** Where it stands: "1080p, 4 more ready". */
		detail: string;
		onclick: () => void;
		disabled?: boolean;
	}
</script>

<script lang="ts">
	import { useLayout } from '../ui/layout.svelte.js';
	import Menu from '../ui/Menu.svelte';

	/** The jobs done once in a while. The likeliest comes first, which on a phone is lowest. */
	let { items, playing }: { items: MoreItem[]; playing: string } = $props();
	const layout = useLayout();
	const list = $derived(layout.phone ? [...items].reverse() : items);
</script>

<Menu id="more" label="More" width={400} phoneWidth={300}>
	<div class={['items', { phone: layout.phone }]}>
		{#each list as i (i.label)}
			<button disabled={i.disabled} onclick={i.onclick}>
				<span>{i.label}</span><b>{i.detail}</b>
			</button>
		{/each}
		<p>Playing: {playing}</p>
	</div>
</Menu>

<style>
	.items {
		display: flex;
		flex-direction: column;
	}
	button {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		min-height: 48px;
		padding: 4px 12px;
		border-radius: 10px;
		font-weight: 500;
		text-align: left;
	}
	button:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.1);
	}
	span {
		flex: 1;
	}
	b {
		font-size: 14px;
		font-weight: 600;
		text-align: right;
	}
	p {
		margin: 4px 12px 6px;
		color: var(--text-lo);
		font-size: 13.5px;
	}
	.phone {
		overflow-y: auto;
		scrollbar-width: none;
	}
	.phone p {
		order: -1;
	}
</style>
