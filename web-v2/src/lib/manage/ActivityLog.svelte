<script lang="ts">
	import { EmptyState, StatusPill, type Tone, toasts } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import * as api from '#lib/api/index.js';
	import type { ActivityEvent, PaginatedResponse } from '#lib/api/types.js';
	import Rows from './Rows.svelte';
	import Row from './Row.svelte';
	import { entityHref, entityLabel } from './entity.js';
	import { appLink } from '#lib/media/links.js';
	import { ago } from './time.js';
	import { dayTag, joinMeta } from '#lib/media/format.js';
	import { onDebounced, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';

	let { log }: { log: PaginatedResponse<ActivityEvent> } = $props();

	let items = $state<ActivityEvent[]>([]);
	let cursor = $state<string | null>(null);
	$effect(() => {
		items = log.items;
		cursor = log.next_cursor;
	});

	const KIND: Record<string, { label: string; tone: Tone }> = {
		imported: { label: 'Added', tone: 'ok' },
		grabbed: { label: 'Grabbed', tone: 'busy' },
		deleted: { label: 'Deleted', tone: 'quiet' },
		failed: { label: 'Failed', tone: 'bad' },
		synced: { label: 'Synced', tone: 'ok' },
		merged: { label: 'Merged', tone: 'quiet' },
		delivered: { label: 'Delivered', tone: 'ok' }
	};

	const days = $derived.by(() => {
		const out: { day: string; items: ActivityEvent[] }[] = [];
		for (const e of items) {
			const day = dayTag(e.created_at);
			if (out.at(-1)?.day === day) out.at(-1)!.items.push(e);
			else out.push({ day, items: [e] });
		}
		return out;
	});

	async function reloadFirst() {
		if (items.length > 60) return;
		try {
			const res = await api.getActivity(undefined, 50);
			items = res.items;
			cursor = res.next_cursor;
		} catch (e) {
			toasts.error('Could not refresh the activity log', e);
		}
	}
	const kinds = [
		'activity_log_updated',
		'library_updated',
		'movie_updated',
		'tv_show_updated'
	] as const;
	const live = kinds.map((k) => [k, onDebounced(k, () => void reloadFirst(), 500, 4000)] as const);
	const resync = onReconnect(() => void reloadFirst());
	onDestroy(() => {
		for (const [k, cb] of live) off(k, cb);
		offReconnect(resync);
	});

	async function more() {
		if (!cursor) return;
		try {
			const res = await api.getActivity(cursor, 50);
			items = [...items, ...res.items];
			cursor = res.next_cursor;
		} catch (e) {
			toasts.error('Could not load more', e);
		}
	}

	const href = (e: ActivityEvent) =>
		e.event_kind === 'deleted'
			? null
			: e.url
				? appLink(e.url)
				: entityHref(e.entity_type, e.entity_id);
</script>

{#if items.length === 0}
	<EmptyState
		title="Nothing has happened yet"
		detail="Imports, downloads and syncs show up here."
	/>
{:else}
	{#each days as d (d.day + d.items[0].id)}
		<h2 class="day">{d.day}</h2>
		<Rows label={d.day}>
			{#each d.items as e (e.id)}
				{@const k = KIND[e.event_kind] ?? { label: e.event_kind, tone: 'quiet' as Tone }}
				<Row
					title={e.title}
					href={href(e)}
					sub={joinMeta(
						e.entity_type ? entityLabel(e.entity_type) : null,
						e.subtitle,
						ago(e.created_at)
					)}
					art={e.image_url}
					artRatio={e.entity_type === 'episode' ? '16 / 9' : '2 / 3'}
				>
					{#snippet pill()}<StatusPill label={k.label} tone={k.tone} />{/snippet}
				</Row>
			{/each}
		</Rows>
	{/each}
	{#if cursor}<div class="more">
			<button class="btn btn-quiet" onclick={more}>Load more</button>
		</div>{/if}
{/if}

<style>
	.day {
		font-size: var(--fs-md);
		color: var(--text-lo);
		margin: 24px 0 8px;
	}
	.more {
		display: flex;
		justify-content: center;
		margin-top: 20px;
	}
</style>
