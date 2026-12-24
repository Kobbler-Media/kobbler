<script lang="ts">
	import type { GuideChannel } from './guide.js';
	import { channelMark } from './mark.js';

	/** Who a row belongs to. IPTV channels go by name: most of their icons are dead links. */
	let { channel }: { channel: Pick<GuideChannel, 'name' | 'logo' | 'source'> } = $props();

	let failed = $state<string | null>(null);
	const logo = $derived(
		channel.source === 'tuner' && channel.logo !== failed ? channel.logo : null
	);
</script>

{#if logo}
	<img
		src={logo}
		alt={channel.name}
		title={channel.name}
		decoding="async"
		onerror={() => (failed = logo)}
	/>
{:else}
	<span class="name" title={channel.name}>{channelMark(channel.name).text}</span>
{/if}

<style>
	img {
		max-width: var(--mark-w, 100%);
		max-height: var(--mark-h, 32px);
		object-fit: contain;
		background: var(--logo-plate);
		border-radius: 8px;
	}
	:global([data-theme='light']) img {
		padding: 5px 8px;
	}
	.name {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
		overflow-wrap: anywhere;
		font-weight: 600;
		font-size: var(--mark-fs, 14px);
		line-height: 1.2;
	}
</style>
