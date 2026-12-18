<script lang="ts">
	import { EmptyState, StatusPill, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { ChatLogsQuery, ChatLogsResponse, ChatTurnLogEntry } from '#lib/api/chat.js';
	import type { UserSummary } from '#lib/api/types.js';
	import Rows from './Rows.svelte';
	import Row from './Row.svelte';
	import ChatTurn from './ChatTurn.svelte';
	import { setQuery } from './query.js';
	import { ago } from './time.js';
	import { joinMeta } from '#lib/media/format.js';

	let {
		chat,
		users,
		filters
	}: { chat: ChatLogsResponse; users: UserSummary[]; filters: ChatLogsQuery } = $props();

	let logs = $state<ChatTurnLogEntry[]>([]);
	let open = $state<string | null>(null);
	let q = $state('');
	$effect(() => {
		logs = chat.logs;
		q = filters.q ?? '';
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	const onQ = (v: string) => {
		q = v;
		clearTimeout(timer);
		timer = setTimeout(() => void setQuery({ q: v.trim() || null }), 350);
	};

	async function more() {
		try {
			const res = await api.getChatLogs({ ...filters, offset: logs.length });
			logs = [...logs, ...res.logs];
		} catch (e) {
			toasts.error('Could not load more', e);
		}
	}

	const STAGE: Record<string, string> = {
		extract: 'Extract failed',
		resolve: 'Resolve failed',
		action: 'Action failed'
	};
	const who = (id: string | null) =>
		users.find((u) => u.id === id)?.display_name || users.find((u) => u.id === id)?.email || null;
	const title = (l: ChatTurnLogEntry) =>
		l.content?.user_message?.trim() || (l.content ? '(empty message)' : 'Private conversation');
</script>

<div class="filters">
	<input
		class="input"
		type="search"
		placeholder="Search your own messages"
		value={q}
		oninput={(e) => onQ(e.currentTarget.value)}
		aria-label="Search your own messages"
	/>
	<select
		class="select"
		value={filters.transport ?? ''}
		onchange={(e) => setQuery({ transport: e.currentTarget.value || null })}
		aria-label="Transport"
	>
		<option value="">Every app</option>
		<option value="web">Web</option>
		<option value="google_chat">Google Chat</option>
		<option value="discord">Discord</option>
	</select>
	<select
		class="select"
		value={filters.status ?? ''}
		onchange={(e) => setQuery({ status: e.currentTarget.value || null })}
		aria-label="Outcome"
	>
		<option value="">Every turn</option>
		<option value="ok">Succeeded</option>
		<option value="failed">Failed</option>
	</select>
	<select
		class="select"
		value={filters.user_id ?? ''}
		onchange={(e) => setQuery({ user: e.currentTarget.value || null })}
		aria-label="User"
	>
		<option value="">Everyone</option>
		{#each users as u (u.id)}<option value={u.id}>{u.display_name || u.email}</option>{/each}
	</select>
</div>

<p class="muted count">{chat.total} turn{chat.total === 1 ? '' : 's'}</p>

{#if logs.length === 0}
	<EmptyState title="No chat turns match" detail="Clear a filter or search for something else." />
{:else}
	<Rows label="Chat turns">
		{#each logs as l (l.id)}
			<Row
				title={title(l)}
				noArt
				sub={joinMeta(
					l.transport === 'google_chat' ? 'Google Chat' : l.transport,
					who(l.user_id),
					l.tool_call_count
						? `${l.tool_call_count} tool call${l.tool_call_count === 1 ? '' : 's'}`
						: null,
					`${l.total_ms ?? 0} ms`,
					ago(l.created_at)
				)}
				tone={l.succeeded ? undefined : 'bad'}
			>
				{#if open === l.id}<ChatTurn log={l} />{/if}
				{#snippet pill()}<StatusPill
						label={l.succeeded ? 'Answered' : (STAGE[l.failed_stage ?? ''] ?? 'Failed')}
						tone={l.succeeded ? 'ok' : 'bad'}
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
	{#if logs.length < chat.total}<div class="more">
			<button class="btn btn-quiet" onclick={more}>Load more</button>
		</div>{/if}
{/if}

<style>
	.filters {
		display: grid;
		grid-template-columns: 2fr repeat(3, 1fr);
		gap: 8px;
	}
	@media (max-width: 899px) {
		.filters {
			grid-template-columns: 1fr 1fr;
		}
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
