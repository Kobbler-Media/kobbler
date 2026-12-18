<script lang="ts">
	let {
		tabs,
		current,
		label
	}: { tabs: { href: string; label: string; id: string }[]; current: string; label: string } =
		$props();
</script>

<nav class="tabs" aria-label={label}>
	{#each tabs as t (t.id)}
		<a
			href={t.href}
			class:on={t.id === current}
			aria-current={t.id === current ? 'page' : undefined}
		>
			{t.label}
		</a>
	{/each}
</nav>

<style>
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--line-soft);
		overflow-x: auto;
		scrollbar-width: none;
		margin-bottom: 20px;
	}
	a {
		display: inline-flex;
		align-items: center;
		min-height: 48px;
		padding: 0 14px;
		color: var(--text-lo);
		font-weight: 600;
		white-space: nowrap;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
	}
	a:hover {
		color: var(--text-hi);
	}
	a.on {
		color: var(--text-hi);
		border-bottom-color: var(--action);
	}
</style>
