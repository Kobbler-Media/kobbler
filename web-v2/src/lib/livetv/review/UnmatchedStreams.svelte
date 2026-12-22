<script lang="ts">
	import {
		assignIptvUnmatched,
		createChannelFromUnmatched,
		dismissIptvUnmatched,
		getIptvUnmatched
	} from '#lib/api/iptv.js';
	import type { IptvUnmatchedSource } from '#lib/api/types.js';
	import ChannelLogo from '#lib/livetv/ChannelLogo.svelte';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import { toasts, SectionCard } from '@koblibs/ui';
	import AssignStreamDialog from './AssignStreamDialog.svelte';
	import { matchLabel, streamMeta, UNMATCHED_PAGE, type UnmatchedPage } from './unmatched.js';

	// Provider names come from an admin-only list, so managers see streams without them.
	let {
		unmatched,
		providers = []
	}: { unmatched: UnmatchedPage; providers?: { id: string; name: string }[] } = $props();

	let items = $state<IptvUnmatchedSource[]>([]);
	let total = $state(0);
	let busy = $state<string | null>(null);
	let picking = $state<IptvUnmatchedSource | null>(null);
	let loadingMore = $state(false);
	$effect(() => {
		items = unmatched.items;
		total = unmatched.total;
	});

	const providerName = (id: string) => providers.find((p) => p.id === id)?.name;
	const label = (s: IptvUnmatchedSource) => s.name ?? 'Unnamed stream';

	async function act(
		s: IptvUnmatchedSource,
		run: () => Promise<unknown>,
		ok: string,
		fail: string
	) {
		busy = s.id;
		try {
			await run();
			items = items.filter((x) => x.id !== s.id);
			total = Math.max(0, total - 1);
			toasts.show(ok);
		} catch (e) {
			toasts.error(fail, e);
			throw e;
		} finally {
			busy = null;
		}
	}

	const assign = (s: IptvUnmatchedSource, ch: { id: string; name: string }) =>
		act(
			s,
			() => assignIptvUnmatched(s.id, ch.id),
			`Added ${label(s)} to ${ch.name}`,
			`Could not add ${label(s)} to ${ch.name}`
		);
	const create = (s: IptvUnmatchedSource) =>
		act(
			s,
			() => createChannelFromUnmatched(s.id),
			`Made ${label(s)} a channel`,
			`Could not make ${label(s)} a channel`
		).catch(() => {});
	const dismiss = (s: IptvUnmatchedSource) =>
		act(
			s,
			() => dismissIptvUnmatched(s.id),
			`Dismissed ${label(s)}`,
			`Could not dismiss ${label(s)}`
		).catch(() => {});

	async function more() {
		loadingMore = true;
		try {
			const page = await getIptvUnmatched(UNMATCHED_PAGE, items.length);
			const seen = new Set(items.map((s) => s.id));
			items = [...items, ...page.items.filter((s) => !seen.has(s.id))];
			total = page.total;
		} catch (e) {
			toasts.error('Could not load more streams', e);
		} finally {
			loadingMore = false;
		}
	}
</script>

<SectionCard
	id="iptvUnmatched"
	title="Unmatched streams"
	help="Streams your IPTV sources send that did not match a channel. Add each one to a channel, make it a channel of its own, or dismiss it."
>
	{#snippet actions()}
		{#if total}<span class="count">{total} to review</span>{/if}
	{/snippet}
	{#if items.length === 0}
		<p class="empty">Every stream matched a channel.</p>
	{:else}
		<ul>
			{#each items as s (s.id)}
				{const suggestion = $derived(
					s.suggested_channel_id ? unmatched.suggested[s.suggested_channel_id] : undefined
				)}
				<li class={{ busy: busy === s.id }}>
					<ChannelLogo name={label(s)} logo={s.icon_url} size={44} />
					<div class="text">
						<strong>{label(s)}</strong>
						<span class="muted">{streamMeta(s, providerName(s.provider_id))}</span>
						{#if suggestion}<span class="hint">
								{matchLabel(s.suggested_confidence)}: {suggestion}
							</span>{/if}
					</div>
					<div class="acts">
						{#if suggestion && s.suggested_channel_id}
							{const id = $derived(s.suggested_channel_id)}
							<button
								class="btn btn-ghost btn-sm"
								disabled={busy === s.id}
								onclick={() => assign(s, { id, name: suggestion }).catch(() => {})}
							>
								Add to {suggestion}
							</button>
						{:else}
							<button
								class="btn btn-ghost btn-sm"
								disabled={busy === s.id}
								onclick={() => (picking = s)}
							>
								Add to a channel…
							</button>
						{/if}
						<MoreMenu label="More for {label(s)}" disabled={busy === s.id}>
							{#if suggestion}<button role="menuitem" onclick={() => (picking = s)}>
									Add to another channel…
								</button>{/if}
							<button role="menuitem" onclick={() => create(s)}>Make it a new channel</button>
							<hr />
							<button role="menuitem" onclick={() => dismiss(s)}>Dismiss</button>
						</MoreMenu>
					</div>
				</li>
			{/each}
		</ul>
		{#if total > items.length}
			<div class="more">
				<button class="btn btn-quiet btn-sm" disabled={loadingMore} onclick={more}>
					Show more streams
				</button>
			</div>
		{/if}
	{/if}
</SectionCard>

{#if picking}
	{const s = $derived(picking)}
	<AssignStreamDialog
		stream={label(s)}
		onClose={() => (picking = null)}
		onAssign={(ch) => assign(s, ch)}
	/>
{/if}

<style>
	.count {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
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
		gap: 14px;
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
		transition: opacity 0.15s;
	}
	li:first-child {
		border-top: 0;
	}
	li.busy {
		opacity: 0.5;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.text strong,
	.text span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.muted {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.hint {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.acts {
		display: flex;
		align-items: center;
		gap: 4px;
		flex: none;
	}
	.more {
		display: flex;
		justify-content: center;
		padding-top: 8px;
	}
	@media (max-width: 600px) {
		li {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
		}
		.acts {
			grid-column: 1 / -1;
			justify-content: flex-end;
		}
	}
</style>
