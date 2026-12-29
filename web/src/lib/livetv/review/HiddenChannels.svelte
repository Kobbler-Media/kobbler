<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { updateIptvChannel, type IptvChannelInfo } from '#lib/api/iptv.js';
	import ChannelLogo from '#lib/livetv/ChannelLogo.svelte';
	import { route } from '#lib/shell/link.js';
	import { toasts, SectionCard } from '@koblibs/ui';

	let { channels, total }: { channels: IptvChannelInfo[]; total: number } = $props();
	let busy = $state<string | null>(null);

	async function show(c: IptvChannelInfo) {
		busy = c.id;
		try {
			await updateIptvChannel(c.id, { enabled: true });
			toasts.show(`${c.name} is back in the channel list`);
			await invalidateAll();
		} catch (e) {
			toasts.error(`Could not show ${c.name}`, e);
		} finally {
			busy = null;
		}
	}
</script>

<SectionCard
	id="iptvHidden"
	title="Hidden channels"
	help="Channels hidden from the channel list and the guide."
>
	{#if !total}
		<p class="empty">No channels are hidden.</p>
	{:else}
		<ul>
			{#each channels as c (c.id)}
				<li>
					<ChannelLogo name={c.name} logo={c.icon_url} size={36} />
					<a href={route('/livetv/iptv/[id]', { id: c.id })}>{c.name}</a>
					<button class="btn btn-quiet btn-sm" disabled={busy === c.id} onclick={() => show(c)}>
						Show
					</button>
				</li>
			{/each}
		</ul>
		{#if total > channels.length}<p class="muted">And {total - channels.length} more.</p>{/if}
	{/if}
</SectionCard>

<style>
	.empty {
		color: var(--text-lo);
		padding: 8px 0;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 52px;
		border-top: 1px solid var(--line-soft);
	}
	li:first-child {
		border-top: 0;
	}
	a {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a:hover {
		text-decoration: underline;
	}
	.muted {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		padding-top: 8px;
	}
</style>
