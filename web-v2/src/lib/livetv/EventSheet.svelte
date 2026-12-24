<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import { Modal } from '@koblibs/ui';
	import type { IptvEvent } from '#lib/api/iptv.js';
	import { joinMeta } from '#lib/media/format.js';
	import { eventNames } from './events.js';
	import { clock, dayLabel } from './guide.js';
	import { watchChannelHref } from './links.js';
	import { streamName } from './mark.js';
	import StarButton from './StarButton.svelte';

	/** Every channel carrying a match, best first, and its sides to follow. */
	let { event: e, now, onClose }: { event: IptvEvent; now: number; onClose: () => void } = $props();
	const names = $derived(eventNames(e));
</script>

<Modal title={names.join(' v ')} {onClose} width="480px" sheet bottomSheet>
	<p class="muted when">
		{joinMeta(
			e.competition,
			e.live
				? `Started ${clock(e.starts_at)}`
				: `${dayLabel(e.starts_at, now)} ${clock(e.starts_at)}`
		)}
	</p>
	<ul>
		{#each names as name, i (i)}
			<li><span>{name}</span> <StarButton title={name} match="contains" /></li>
		{/each}
	</ul>
	<h4>{e.channels.length === 1 ? 'Stream' : 'Streams'}</h4>
	<ul>
		{#each e.channels as c (c.id)}
			<li>
				<a href={watchChannelHref('iptv', c.id)} title={c.name}>
					<Play size={16} fill="currentColor" />
					{streamName(c.name)}
				</a>
			</li>
		{/each}
	</ul>
</Modal>

<style>
	.when {
		margin: 12px 0 4px;
	}
	h4 {
		margin: 14px 0 4px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		border-bottom: 1px solid var(--line-soft);
	}
	a {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		overflow-wrap: anywhere;
	}
	a:hover {
		color: var(--action);
	}
	a :global(svg) {
		flex: none;
	}
</style>
