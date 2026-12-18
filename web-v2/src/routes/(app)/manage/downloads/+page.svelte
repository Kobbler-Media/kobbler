<script lang="ts">
	import { onDestroy } from 'svelte';
	import { page } from '$app/state';
	import X from '@lucide/svelte/icons/x';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import * as api from '#lib/api/index.js';
	import type { EnrichedDownload } from '#lib/api/wanted.js';
	import type { KobloadDownloadEvent } from '#lib/api/types.js';
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import Segmented from '#lib/manage/Segmented.svelte';
	import Rows from '#lib/manage/Rows.svelte';
	import Row from '#lib/manage/Row.svelte';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import { StatusPill, Confirm, EmptyState, toasts } from '@koblibs/ui';
	import {
		applyEvent,
		canCancel,
		canRetry,
		ingestFailed,
		mediaHref,
		progressLine,
		rejectTarget,
		split,
		statusPill,
		type Section
	} from '#lib/manage/downloads.js';
	import { ago } from '#lib/manage/time.js';
	import { joinMeta } from '#lib/media/format.js';
	import { on, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { setQuery } from '#lib/manage/query.js';

	let { data } = $props();

	let items = $state<EnrichedDownload[]>([]);
	let cursor = $state<string | null>(null);
	let busy = $state('');
	let confirm = $state<{
		title: string;
		message: string;
		label: string;
		run: () => Promise<void>;
	} | null>(null);

	$effect(() => {
		items = data.items;
		cursor = data.cursor;
	});

	const tab = $derived((page.url.searchParams.get('tab') as Section) || 'active');
	const parts = $derived(split(items));
	const shown = $derived(parts[tab] ?? []);
	const retryable = $derived(parts.failed.filter(canRetry));

	const onEvent = (e: KobloadDownloadEvent) => (items = applyEvent(items, e));
	const kinds = [
		'kobload_download_snapshot',
		'kobload_download_created',
		'kobload_download_updated'
	] as const;
	for (const k of kinds) on(k, onEvent);
	const resync = onReconnect(() => void reload());
	onDestroy(() => {
		for (const k of kinds) off(k, onEvent);
		offReconnect(resync);
	});

	async function reload() {
		try {
			const res = await api.getDownloads({ limit: 200 });
			items = res.items;
			cursor = res.next_cursor;
		} catch (e) {
			toasts.error('Could not refresh downloads', e);
		}
	}

	async function more() {
		if (!cursor) return;
		try {
			const res = await api.getDownloads({ limit: 200, cursor });
			items = [...items, ...res.items.filter((n) => !items.some((o) => o.id === n.id))];
			cursor = res.next_cursor;
		} catch (e) {
			toasts.error('Could not load more downloads', e);
		}
	}

	async function act(id: string, fn: () => Promise<unknown>, done: string, failed: string) {
		busy = id;
		try {
			await fn();
			toasts.show(done);
			await reload();
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = '';
		}
	}

	async function retryAll() {
		const list = retryable;
		busy = 'all';
		const results = await Promise.allSettled(list.map((d) => api.retryDownload(d.id)));
		busy = '';
		const bad = results.filter((r) => r.status === 'rejected').length;
		if (bad) toasts.show(`${bad} of ${list.length} retries failed`, { kind: 'error' });
		else toasts.show(`Searching again for ${list.length} download${list.length === 1 ? '' : 's'}`);
		await reload();
	}

	const setTab = (id: string) => setQuery({ tab: id === 'active' ? null : id });
	const title = (d: EnrichedDownload) => d.media?.title || d.name;
	const sub = (d: EnrichedDownload) =>
		joinMeta(
			d.media?.subtitle ?? d.media?.author,
			d.media?.series,
			d.protocol,
			d.download_client_name
		);
</script>

<svelte:head><title>Downloads · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title="Downloads">
		{#snippet actions()}
			{#if retryable.length}
				<button class="btn btn-quiet" disabled={busy === 'all'} onclick={retryAll}>
					<RotateCw size={18} /> Retry all failed ({retryable.length})
				</button>
			{/if}
		{/snippet}
	</ManageHeader>

	{#if data.unavailable}
		<EmptyState
			title="Kobload isn't connected"
			detail={auth.isAdmin
				? 'Downloads come from Kobload. Connect it in Settings to start.'
				: 'Downloads come from Kobload. Ask an admin to connect it.'}
		>
			{#if auth.isAdmin}<a
					class="btn btn-quiet"
					href={link('/settings/downloads', { find: 'kobload' })}
				>
					Connect Kobload
				</a>{/if}
		</EmptyState>
	{:else}
		<Segmented
			label="Downloads"
			value={tab}
			onchange={setTab}
			options={[
				{ id: 'active', label: 'Active', count: parts.active.length },
				{ id: 'completed', label: 'Completed', count: parts.completed.length },
				{ id: 'failed', label: 'Failed', count: parts.failed.length }
			]}
		/>

		{#if shown.length === 0}
			<div class="list">
				<EmptyState
					title={tab === 'active'
						? 'Nothing is downloading'
						: tab === 'failed'
							? 'No failed downloads'
							: 'No finished downloads yet'}
					detail={tab === 'active'
						? 'Wanted titles start downloading here when a release is found.'
						: undefined}
				/>
			</div>
		{:else}
			<div class="list">
				<Rows label="{tab} downloads">
					{#each shown as d (d.id)}
						{@const sp = statusPill(d)}
						{@const target = rejectTarget(d)}
						<Row
							title={title(d)}
							href={mediaHref(d)}
							sub={sub(d)}
							art={d.media?.cover_url}
							tone={tab === 'failed' ? 'bad' : undefined}
						>
							{#if d.status === 'downloading'}
								<div
									class="bar"
									role="progressbar"
									aria-label="Progress"
									aria-valuenow={Math.round(d.progress ?? 0)}
									aria-valuemin={0}
									aria-valuemax={100}
								>
									<span style:width="{d.progress ?? 0}%"></span>
								</div>
								<span class="muted">{progressLine(d)}</span>
							{:else if ingestFailed(d)}
								Couldn't add it to the library: {d.callback_error} · {ago(d.updated_at)}
							{:else if tab === 'failed'}
								{d.error || d.last_poll_error || 'The download failed.'} · {ago(d.updated_at)}
							{:else if tab === 'completed'}
								<span class="muted">
									{d.status === 'needs_review' ? 'Sent to the ingest queue' : 'Added'}
									{ago(d.updated_at)}
								</span>
							{/if}
							{#snippet pill()}<StatusPill label={sp.label} tone={sp.tone} />{/snippet}
							{#snippet actions()}
								{#if canRetry(d)}
									<button
										class="btn btn-quiet btn-sm"
										disabled={!!busy}
										onclick={() =>
											act(
												d.id,
												() => api.retryDownload(d.id),
												'Searching again',
												'Could not retry'
											)}
									>
										Retry
									</button>
								{:else if ingestFailed(d)}
									<button
										class="btn btn-quiet btn-sm"
										disabled={!!busy}
										onclick={() =>
											act(
												d.id,
												() => api.retryCallback(d.id),
												'Import retried',
												'Could not retry the import'
											)}
									>
										Retry import
									</button>
								{:else if canCancel(d)}
									<button
										class="icon-btn"
										aria-label="Cancel {title(d)}"
										disabled={!!busy}
										onclick={() =>
											(confirm = {
												title: 'Cancel this download?',
												message: `${title(d)} stops downloading and its partial files are removed.`,
												label: 'Cancel download',
												run: () =>
													act(
														d.id,
														() => api.cancelDownload(d.id),
														'Download cancelled',
														'Could not cancel'
													)
											})}
									>
										<X size={20} />
									</button>
								{/if}
								<MoreMenu label="More for {title(d)}" disabled={!!busy}>
									{#if target && tab === 'active'}
										<button
											role="menuitem"
											onclick={() =>
												(confirm = {
													title: 'Reject this release?',
													message: `Kobload drops ${d.name} and looks for a different release of ${title(d)}.`,
													label: 'Reject release',
													run: () =>
														act(
															d.id,
															() => api.rejectDownload(target.type, target.id),
															'Release rejected, searching again',
															'Could not reject the release'
														)
												})}
										>
											Reject release and find another
										</button>
									{/if}
									{#if tab !== 'active' && auth.isAdmin}
										<button
											role="menuitem"
											onclick={() =>
												act(
													d.id,
													() => api.removeDownload(d.id),
													'Removed from the list',
													'Could not remove it'
												)}
										>
											Remove from list
										</button>
									{/if}
									{#if d.media}
										{@const href = mediaHref(d)}
										{#if href}<a role="menuitem" {href}>Open {title(d)}</a>{/if}
									{/if}
								</MoreMenu>
							{/snippet}
						</Row>
					{/each}
				</Rows>
			</div>
		{/if}
		{#if cursor}
			<div class="more"><button class="btn btn-quiet" onclick={more}>Load more</button></div>
		{/if}
	{/if}
</div>

{#if confirm}
	{@const c = confirm}
	<Confirm
		title={c.title}
		message={c.message}
		confirmLabel={c.label}
		onCancel={() => (confirm = null)}
		onConfirm={async () => {
			confirm = null;
			await c.run();
		}}
	/>
{/if}

<style>
	.list {
		margin-top: 20px;
	}
	.bar {
		height: 4px;
		margin: 6px 0 4px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
		max-width: 420px;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-down);
		transition: width 0.4s var(--ease);
	}
	.more {
		display: flex;
		justify-content: center;
		margin-top: 20px;
	}
</style>
