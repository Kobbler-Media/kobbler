<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import type { CalendarItem } from '#lib/api/types.js';
	import { appLink } from '#lib/media/links.js';
	import { link } from '#lib/shell/link.js';

	let { items }: { items: CalendarItem[] } = $props();
	const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short' });
</script>

<nav class="week" aria-label="This week">
	<a class="lead" href={link('/calendar')}><CalendarDays size={18} /> This week</a>
	<ul>
		{#each items.slice(0, 8) as c (c.id)}
			<li>
				<a href={appLink(c.link)}>
					<strong>{c.title}</strong>{#if c.subtitle}<span class="sub">{c.subtitle}</span>{/if} · {day(
						c.date
					)}
				</a>
			</li>
		{/each}
	</ul>
	<a class="all" href={link('/calendar')}>Calendar</a>
</nav>

<style>
	.week {
		display: flex;
		align-items: center;
		gap: 16px;
		margin: 20px var(--gutter) 0;
		padding: 0 6px 0 16px;
		height: 48px;
		border-radius: var(--r3);
		background: color-mix(in srgb, var(--bg) 55%, transparent);
		border: 1px solid var(--line-soft);
		font-size: var(--fs-sm);
		overflow: hidden;
	}
	.lead {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--acc-cal);
		font-weight: 650;
		flex: none;
	}
	ul {
		flex: 1;
		display: flex;
		gap: 22px;
		list-style: none;
		margin: 0;
		padding: 0;
		overflow: hidden;
		white-space: nowrap;
		mask-image: linear-gradient(to right, black 85%, transparent);
	}
	li a {
		color: var(--text-md);
	}
	li a:hover {
		color: var(--text-hi);
	}
	.sub {
		margin-left: 6px;
	}
	strong {
		color: var(--text-hi);
		font-weight: 600;
	}
	.all {
		flex: none;
		padding: 8px 12px;
		color: var(--text-lo);
	}
	@media (max-width: 700px) {
		.all {
			display: none;
		}
	}
</style>
