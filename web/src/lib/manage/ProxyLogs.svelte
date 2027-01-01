<script lang="ts">
	import { EmptyState, StatusPill, Confirm, toasts } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import { addPage } from '#lib/state/addPage.js';
	import type { ProxyLogEntry, ProxyLogsQuery, ProxyLogsResponse } from '#lib/api/ops.js';
	import Rows from './Rows.svelte';
	import Row from './Row.svelte';
	import ProxyLogDetail from './ProxyLogDetail.svelte';
	import { setQuery } from './query.js';
	import { statusTone } from './health.js';
	import { ago } from './time.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { onDebounced, off } from '#lib/state/events.svelte.js';

	let {
		proxy,
		query,
		filter,
		alerts
	}: { proxy: ProxyLogsResponse; query: ProxyLogsQuery; filter: string; alerts: boolean } =
		$props();

	let logs = $state<ProxyLogEntry[]>([]);
	let total = $state(0);
	let open = $state<string | null>(null);
	let text = $state('');
	let clearing = $state(false);
	$effect(() => {
		logs = proxy.logs;
		total = proxy.total;
		text = filter;
	});

	async function head() {
		if (logs.length > 50 || document.visibilityState !== 'visible') return;
		try {
			const res = await api.getProxyLogs(query);
			logs = res.logs;
			total = res.total;
		} catch (e) {
			toasts.error('Could not refresh the proxy log', e);
		}
	}
	const live = onDebounced('proxy_log_created', () => void head(), 700, 4000);
	onDestroy(() => off('proxy_log_created', live));

	let timer: ReturnType<typeof setTimeout> | undefined;
	const onText = (v: string) => {
		text = v;
		clearTimeout(timer);
		timer = setTimeout(() => void setQuery({ q: v.trim() || null }), 400);
	};

	async function more() {
		try {
			const res = await api.getProxyLogs({ ...query, offset: logs.length });
			logs = addPage(logs, res.logs, (l) => l.id);
			total = res.total;
		} catch (e) {
			toasts.error('Could not load more', e);
		}
	}
</script>

<div class="bar">
	<input
		class="input"
		type="search"
		value={text}
		oninput={(e) => onText(e.currentTarget.value)}
		placeholder="Filter: GET error library/sync"
		aria-label="Filter. Methods and severities are recognised, other words match the path."
	/>
	<label class="check">
		<input
			type="checkbox"
			checked={alerts}
			onchange={(e) => setQuery({ alerts: e.currentTarget.checked ? '1' : null })}
		/> Alerts only
	</label>
	<a class="btn btn-quiet btn-sm" href={api.getProxyLogsExportUrl(true)} download>Export as ZIP</a>
	<button class="btn btn-quiet btn-sm danger" disabled={!total} onclick={() => (clearing = true)}>
		Clear all…
	</button>
</div>
<p class="muted count">
	{total.toLocaleString()} request{total === 1 ? '' : 's'} logged by the Kobo sync proxy
</p>

{#if logs.length === 0}
	<EmptyState
		title={filter || alerts ? 'Nothing matches' : 'No requests logged yet'}
		detail={filter || alerts
			? 'Clear the filter to see every request.'
			: 'Turn on Kobo request logging in Settings, E-readers and Kobo, Advanced view.'}
	/>
{:else}
	<Rows label="Proxy requests">
		{#each logs as l (l.id)}
			<Row
				title="{l.request_method} {l.request_path}"
				noArt
				sub={joinMeta(
					l.decision,
					`${l.total_duration_ms ?? 0} ms`,
					formatBytes(l.response_body_size) || '0 B',
					l.has_alert ? l.alert_message || 'Alert' : null,
					ago(l.created_at)
				)}
				tone={l.severity === 'error' ? 'bad' : undefined}
			>
				{#if open === l.id}<ProxyLogDetail log={l} />{/if}
				{#snippet pill()}<StatusPill
						label={String(l.response_status ?? 'No answer')}
						tone={statusTone(l.response_status)}
					/>{/snippet}
				{#snippet actions()}
					<button
						class="btn btn-quiet btn-sm"
						aria-expanded={open === l.id}
						onclick={() => (open = open === l.id ? null : l.id)}
					>
						{open === l.id ? 'Hide' : 'Details'}
					</button>
				{/snippet}
			</Row>
		{/each}
	</Rows>
	{#if logs.length < total}<div class="more">
			<button class="btn btn-quiet" onclick={more}>Load more</button>
		</div>{/if}
{/if}

{#if clearing}
	<Confirm
		title="Clear the proxy log?"
		message="Every logged request and its saved bodies are deleted. Export first if you need them."
		confirmLabel="Clear log"
		onCancel={() => (clearing = false)}
		onConfirm={async () => {
			const r = await api.clearProxyLogs();
			clearing = false;
			toasts.show(`Cleared ${r.deleted} request${r.deleted === 1 ? '' : 's'}`);
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
	}
	.bar .input {
		flex: 1 1 260px;
		max-width: 480px;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		font-size: var(--fs-sm);
	}
	.check input {
		width: 18px;
		height: 18px;
		accent-color: var(--action);
	}
	.danger {
		color: var(--err);
	}
	.count {
		margin: 16px 0 8px;
		font-size: var(--fs-sm);
	}
	.more {
		display: flex;
		justify-content: center;
		margin-top: 20px;
	}
</style>
