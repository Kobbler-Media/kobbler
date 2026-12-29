<script lang="ts">
	import type { ChatTurnLogEntry } from '#lib/api/chat.js';
	import { prettyJson } from './diff.js';
	import { toasts } from '@koblibs/ui';

	let { log }: { log: ChatTurnLogEntry } = $props();

	const stages = $derived([
		{
			key: 'extract',
			label: 'Extract',
			ms: log.extract_ms,
			error: log.extract_error,
			detail: log.content?.extract_output
		},
		{
			key: 'resolve',
			label: 'Resolve',
			ms: log.resolve_ms,
			error: log.resolve_error,
			detail: log.content?.resolve_candidates
		},
		{
			key: 'action',
			label: 'Action',
			ms: log.action_ms,
			error: log.action_error,
			detail: log.content?.action_result
		}
	]);
	const slots = $derived(Object.entries(log.extract_shape ?? {}));

	async function copy() {
		try {
			await navigator.clipboard.writeText(prettyJson(log));
			toasts.show('Turn copied as JSON');
		} catch (e) {
			toasts.error('Could not copy', e);
		}
	}
</script>

<div class="turn">
	<div class="top">
		<button class="btn btn-quiet btn-sm" onclick={copy}>Copy JSON</button>
		<span class="mono muted">{log.id}</span>
	</div>
	{#if !log.content}
		<p class="note">
			This conversation belongs to someone else. Timings, errors and tool names are shown; what was
			said is not.
		</p>
	{:else}
		<div class="bubbles">
			<p class="bubble user">{log.content.user_message ?? '(no message)'}</p>
			{#if log.content.assistant_text}<p class="bubble bot">
					{log.content.assistant_text}
				</p>{:else}<p class="muted">No reply was produced.</p>{/if}
		</div>
	{/if}
	{#if log.turn_error}<pre class="err">{log.turn_error}</pre>{/if}

	<div class="stages">
		{#each stages as s (s.key)}
			<section class={['stage', { bad: !!s.error, idle: s.ms === null }]}>
				<header>
					<strong>{s.label}</strong><span class="muted">
						{s.ms === null ? 'not run' : `${s.ms} ms`}
					</span>
				</header>
				{#if s.key === 'extract' && slots.length}
					<ul class="slots">
						{#each slots as [slot, type] (slot)}<li class={{ empty: type === null }}>
								<span class="mono">{slot}</span> <span class="mono muted">{type ?? 'null'}</span>
							</li>{/each}
					</ul>
				{/if}
				{#if s.key === 'resolve'}
					{#if log.resolve_candidate_count !== null}<p class="muted">
							{log.resolve_candidate_count} candidates
						</p>{/if}
					{#if log.content?.resolve_query}<p class="mono">
							query: {log.content.resolve_query}
						</p>{/if}
					{#if log.content?.resolved_ref}<p class="mono">ref: {log.content.resolved_ref}</p>{/if}
				{/if}
				{#if s.key === 'action' && log.action_name}<p class="mono">{log.action_name}</p>{/if}
				{#if s.error}<pre class="err">{s.error}</pre>{/if}
				{#if s.detail}<pre>{prettyJson(s.detail as object)}</pre>{/if}
			</section>
		{/each}
	</div>

	<dl>
		<dt>Model</dt>
		<dd>{[log.llm_provider, log.llm_model].filter(Boolean).join(' / ') || 'none'}</dd>
		<dt>Rounds</dt>
		<dd>{log.rounds}</dd>
		<dt>Model time</dt>
		<dd>{log.llm_ms ?? 0} ms</dd>
		<dt>Tokens</dt>
		<dd>{log.prompt_tokens ?? 0} in, {log.completion_tokens ?? 0} out</dd>
		<dt>User</dt>
		<dd class="mono">{log.user_id ?? 'none'}</dd>
		<dt>Session</dt>
		<dd class="mono">{log.session_id ?? 'none'}</dd>
	</dl>

	<h4>Tool calls ({log.tool_call_count})</h4>
	{#if log.tool_call_count === 0}
		<p class="muted">No tools were called.</p>
	{:else if log.content}
		{#each log.content.tool_calls as c, i (i)}
			<section class={['stage', { bad: !!c.error }]}>
				<header>
					<strong class="mono">{c.name}</strong><span class="muted">{c.duration_ms} ms</span>
				</header>
				{#if c.arguments}<pre>{prettyJson(c.arguments as object)}</pre>{/if}
				{#if c.error}<pre class="err">{c.error}</pre>{:else if c.result}<pre>{prettyJson(
							c.result as object
						)}</pre>{/if}
			</section>
		{/each}
	{:else}
		<p class="mono">{log.tool_names.join(', ')}</p>
	{/if}
</div>

<style>
	.turn {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 12px 0 16px;
		color: var(--text-hi);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.mono {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		overflow-wrap: anywhere;
	}
	.note {
		padding: 10px 12px;
		border-radius: var(--r2);
		background: var(--elev1);
		color: var(--text-md);
	}
	.bubbles {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: 720px;
	}
	.bubble {
		padding: 10px 14px;
		border-radius: var(--r3);
		white-space: pre-wrap;
	}
	.user {
		align-self: flex-end;
		background: color-mix(in srgb, var(--action) 18%, transparent);
	}
	.bot {
		background: var(--elev1);
	}
	.stages {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
		gap: 10px;
	}
	.stage {
		padding: 10px 12px;
		border-radius: var(--r2);
		border: 1px solid var(--line-soft);
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.stage.bad {
		border-color: color-mix(in srgb, var(--err) 50%, transparent);
	}
	.stage.idle {
		opacity: 0.6;
	}
	header {
		display: flex;
		justify-content: space-between;
		gap: 8px;
	}
	.slots {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.slots .empty {
		opacity: 0.6;
	}
	pre {
		margin: 0;
		padding: 8px 10px;
		border-radius: var(--r1);
		background: var(--elev1);
		font-size: var(--fs-xs);
		max-height: 260px;
		overflow: auto;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	pre.err {
		color: var(--err);
	}
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 4px 16px;
		margin: 0;
		font-size: var(--fs-sm);
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
	}
	h4 {
		font-size: var(--fs-md);
	}
</style>
