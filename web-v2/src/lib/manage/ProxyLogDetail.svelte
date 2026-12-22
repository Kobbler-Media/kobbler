<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { ProxyLogEntry } from '#lib/api/ops.js';
	import DiffView from './DiffView.svelte';
	import { prettyJson, upstreamCurl } from './diff.js';
	import { entityHref, entityLabel } from './entity.js';
	import { stamp } from './time.js';
	import { formatBytes } from '#lib/media/format.js';

	let { log }: { log: ProxyLogEntry } = $props();
	let view = $state<'side' | 'diff'>('side');
	let full = $state(false);

	const modified = $derived(log.decision === 'modify' && log.upstream_status !== null);
	const headers = (h: Record<string, string> | null) => (h ? prettyJson(h, true) : '');
	const host = $derived(log.request_headers?.Host ?? log.request_headers?.host ?? '');
	const query = $derived(
		log.request_query
			? log.request_query.split('&').map((p) => {
					const [k, ...v] = p.split('=');
					const dec = (s: string) => {
						try {
							return decodeURIComponent(s);
						} catch {
							return s;
						}
					};
					return [dec(k), dec(v.join('='))];
				})
			: []
	);
	const refs = $derived([...new Map(log.entity_refs.map((r) => [r.uuid, r])).values()]);

	async function copy(text: string, what: string) {
		try {
			await navigator.clipboard.writeText(text);
			toasts.show(`${what} copied`);
		} catch (e) {
			toasts.error(`Could not copy the ${what.toLowerCase()}`, e);
		}
	}
	const json = () =>
		JSON.stringify(
			{
				id: log.id,
				request: {
					method: log.request_method,
					path: log.request_path,
					query: log.request_query,
					headers: log.request_headers,
					body: log.request_body
				},
				response: {
					status: log.response_status,
					headers: log.response_headers,
					body: log.response_body
				},
				upstream: log.upstream_url
					? {
							url: log.upstream_url,
							status: log.upstream_status,
							headers: log.upstream_headers,
							body: log.upstream_body,
							duration_ms: log.upstream_duration_ms
						}
					: null,
				decision: log.decision,
				total_duration_ms: log.total_duration_ms,
				notes: log.notes,
				created_at: log.created_at
			},
			null,
			2
		);
	const curl = $derived(upstreamCurl(log));
</script>

{#snippet diffs()}
	<h5>Headers</h5>
	<DiffView
		label="Header changes"
		before={headers(log.upstream_headers)}
		after={headers(log.response_headers)}
	/>
	<h5>Body</h5>
	<DiffView
		label="Body changes"
		before={prettyJson(log.upstream_body, true)}
		after={prettyJson(log.response_body, true)}
	/>
{/snippet}

<div class="detail">
	<dl class="facts">
		<dt>Time</dt>
		<dd>{stamp(log.created_at)}</dd>
		<dt>Proxy URL</dt>
		<dd class="mono">{host}{log.request_path}{log.request_query ? `?${log.request_query}` : ''}</dd>
		{#if log.upstream_url}<dt>Upstream</dt>
			<dd class="mono">
				{log.upstream_url} · {log.upstream_status ?? 'no answer'} in {log.upstream_duration_ms ?? 0} ms
			</dd>{/if}
		<dt>Answer</dt>
		<dd>
			{log.response_status ?? 'none'} · {formatBytes(log.response_body_size) || '0 B'} · {log.total_duration_ms ??
				0} ms · {log.decision}
		</dd>
		{#if log.device_id}<dt>Device</dt>
			<dd class="mono">{log.device_id}</dd>{/if}
	</dl>

	{#if log.alert_message}<p class="alert">{log.alert_message}</p>{/if}
	{#if log.notes}<p class="notes">{log.notes}</p>{/if}
	{#if refs.length}
		<div class="refs">
			{#each refs as r (r.uuid)}
				{const h = $derived(entityHref(r.entity_type, r.uuid))}
				<span class="ref">
					<span class="muted">{entityLabel(r.entity_type)}</span>
					{#if h}<a href={h}>{r.name}</a>{:else}{r.name}{/if}
				</span>
			{/each}
		</div>
	{/if}

	{#if query.length}
		<table class="q">
			<tbody>
				{#each query as [k, v], i (k + i)}<tr><th>{k}</th><td>{v}</td></tr>{/each}
			</tbody>
		</table>
	{/if}

	<div class="btns">
		<button class="btn btn-quiet btn-sm" onclick={() => copy(json(), 'Log')}>Copy as JSON</button>
		{#if curl}<button class="btn btn-quiet btn-sm" onclick={() => copy(curl, 'curl command')}>
				Copy upstream curl
			</button>{/if}
		{#if log.has_request_blob}<a
				class="btn btn-quiet btn-sm"
				href={api.getProxyLogBlobUrl(log.id, 'request')}
				download
			>
				Download request body
			</a>{/if}
		{#if log.has_response_blob}<a
				class="btn btn-quiet btn-sm"
				href={api.getProxyLogBlobUrl(log.id, 'response')}
				download
			>
				Download response body
			</a>{/if}
	</div>

	<h4>Request</h4>
	{#if log.request_headers}<pre>{headers(log.request_headers)}</pre>{/if}
	{#if log.request_body}<pre>{prettyJson(log.request_body)}</pre>{:else}<p class="muted">
			No request body ({log.request_body_size} bytes)
		</p>{/if}

	{#if modified}
		<div class="cmp">
			<h4>What the proxy changed</h4>
			<div class="btns">
				<button
					class="btn btn-quiet btn-sm"
					aria-pressed={view === 'side'}
					onclick={() => (view = 'side')}
				>
					Side by side
				</button>
				<button
					class="btn btn-quiet btn-sm"
					aria-pressed={view === 'diff'}
					onclick={() => (view = 'diff')}
				>
					Diff
				</button>
				<button class="btn btn-quiet btn-sm" onclick={() => (full = true)}>Full screen</button>
			</div>
		</div>
		{#if view === 'diff'}
			{@render diffs()}
		{:else}
			<div class="side">
				<div>
					<h5>From the Kobo store</h5>
					{#if log.upstream_headers}<pre>{headers(log.upstream_headers)}</pre>{/if}
					{#if log.upstream_body}<pre>{prettyJson(log.upstream_body)}</pre>{:else}<p class="muted">
							No body ({log.upstream_body_size} bytes)
						</p>{/if}
				</div>
				<div>
					<h5>Sent to the device</h5>
					{#if log.response_headers}<pre>{headers(log.response_headers)}</pre>{/if}
					{#if log.response_body}<pre>{prettyJson(log.response_body)}</pre>{:else}<p class="muted">
							No body ({log.response_body_size} bytes)
						</p>{/if}
				</div>
			</div>
		{/if}
	{:else}
		<h4>Response</h4>
		{#if log.response_headers}<pre>{headers(log.response_headers)}</pre>{/if}
		{#if log.response_body}<pre>{prettyJson(log.response_body)}</pre>{:else}<p class="muted">
				No response body ({log.response_body_size} bytes)
			</p>{/if}
	{/if}
</div>

{#if full}
	<Modal
		title="{log.request_method} {log.request_path}"
		onClose={() => (full = false)}
		width="min(1200px, 96vw)"
		sheet
	>
		{@render diffs()}
	</Modal>
{/if}

<style>
	.detail {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 8px 0 16px;
		color: var(--text-hi);
		min-width: 0;
	}
	.facts {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 4px 16px;
		margin: 0;
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
		min-width: 0;
	}
	.mono,
	pre,
	.q {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		overflow-wrap: anywhere;
	}
	pre {
		margin: 0;
		padding: 10px 12px;
		border-radius: var(--r2);
		background: var(--elev1);
		white-space: pre-wrap;
		max-height: 420px;
		overflow: auto;
	}
	.alert {
		color: var(--warn);
		font-weight: 600;
	}
	.notes {
		color: var(--text-md);
	}
	.refs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
	}
	.ref a {
		color: var(--action);
	}
	.q {
		border-collapse: collapse;
	}
	.q th {
		text-align: left;
		padding: 2px 16px 2px 0;
		color: var(--text-lo);
		font-weight: 500;
	}
	.btns {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.btns [aria-pressed='true'] {
		background: var(--elev3);
	}
	h4 {
		font-size: var(--fs-md);
		margin-top: 8px;
	}
	h5 {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		margin: 6px 0 4px;
	}
	.cmp {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.side {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
		gap: 12px;
	}
	.side > div {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
</style>
