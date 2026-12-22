<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Tv from '@lucide/svelte/icons/tv';
	import X from '@lucide/svelte/icons/x';
	import type { UserNotification } from '#lib/api/types.js';
	import { ago } from '#lib/manage/time.js';

	let {
		n,
		onopen,
		onread,
		onremove
	}: {
		n: UserNotification;
		onopen: () => void;
		onread: () => void;
		onremove: () => void;
	} = $props();

	const Icon = $derived.by(() => {
		const t = n.entity_type ?? '';
		if (t === 'book') return BookOpen;
		if (t === 'movie') return Clapperboard;
		return /episode|season|show|tv/.test(t) ? Tv : Bell;
	});
</script>

<li class={{ unread: !n.read }}>
	<button class="open" onclick={onopen}>
		<span class="ic"><Icon size={18} /></span>
		<span class="body">
			<span class="t">{n.title}</span>
			{#if n.message}<span class="m">{n.message}</span>{/if}
			<span class="when">{ago(n.created_at)}</span>
		</span>
	</button>
	{#if !n.read}
		<button class="side" aria-label="Mark {n.title} read" title="Mark read" onclick={onread}>
			<span class="dot"></span>
		</button>
	{/if}
	<button class="side remove" aria-label="Remove {n.title}" title="Remove" onclick={onremove}>
		<X size={16} />
	</button>
</li>

<style>
	li {
		display: flex;
		align-items: center;
		padding-right: 6px;
		border-radius: var(--r2);
	}
	li:hover {
		background: var(--elev2);
	}
	.open {
		flex: 1;
		min-width: 0;
		display: flex;
		gap: 12px;
		padding: 10px 4px 10px 10px;
		text-align: left;
	}
	.ic {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		background: var(--elev3);
		color: var(--text-md);
	}
	.unread .ic {
		background: color-mix(in srgb, var(--acc-notif) 22%, transparent);
		color: var(--acc-notif);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.t {
		font-weight: 500;
	}
	.unread .t {
		font-weight: 700;
	}
	.m,
	.when {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.when {
		font-size: var(--fs-xs);
	}
	.side {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: var(--hit);
		border-radius: var(--r2);
	}
	.side:hover {
		background: var(--elev3);
	}
	.dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--acc-notif);
	}
	.remove {
		color: var(--text-lo);
	}
	.remove:hover {
		color: var(--text-hi);
	}
</style>
