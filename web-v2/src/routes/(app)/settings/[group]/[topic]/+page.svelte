<script lang="ts">
	import { topicHref } from '#lib/settings/places.js';

	let { data } = $props();
	const View = $derived(data.View);
</script>

<div class="cols">
	<div class="main">
		{#key data.section.id}<View {...data.props} />{/key}
	</div>
	{#if data.group.sections.length > 1}
		<nav aria-label="More in {data.group.label}">
			<h2>{data.group.label}</h2>
			{#each data.group.sections as s (s.id)}
				<a
					href={topicHref(data.group.id, s.id)}
					aria-current={s.id === data.section.id ? 'page' : undefined}
				>
					{s.title}
				</a>
			{/each}
		</nav>
	{/if}
</div>

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 900px) 220px;
		justify-content: space-between;
		gap: 40px;
		align-items: start;
		max-width: 1320px;
	}
	nav {
		position: sticky;
		top: calc(var(--topbar-h) + 16px);
		display: flex;
		flex-direction: column;
		border-left: 1px solid var(--line-soft);
	}
	nav h2 {
		padding: 0 14px 6px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	nav a {
		padding: 8px 14px;
		margin-left: -1px;
		border-left: 2px solid transparent;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	nav a:hover {
		color: var(--text-hi);
	}
	nav a[aria-current] {
		border-color: var(--action);
		color: var(--text-hi);
		font-weight: 600;
	}
	@media (max-width: 1279px) {
		.cols {
			grid-template-columns: minmax(0, 900px);
		}
		nav {
			display: none;
		}
	}
</style>
