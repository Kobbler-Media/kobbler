<script lang="ts">
	let {
		name,
		logo,
		number = null,
		size = 44
	}: { name: string; logo: string | null; number?: number | null; size?: number } = $props();
	let failed = $state(false);
	$effect(() => {
		void logo;
		failed = false;
	});
	const initials = $derived(
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((w) => w[0]?.toUpperCase())
			.join('')
	);
</script>

<span class="logo" style:--size="{size}px" aria-hidden="true">
	{#if logo && !failed}
		<img src={logo} alt="" loading="lazy" onerror={() => (failed = true)} />
	{:else}
		<span class="fallback">{number ?? initials}</span>
	{/if}
</span>

<style>
	.logo {
		display: grid;
		place-items: center;
		width: calc(var(--size) * 1.4);
		height: var(--size);
		flex: none;
		border-radius: var(--r1);
		background: var(--elev2);
		overflow: hidden;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		padding: 4px;
	}
	.fallback {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: max(var(--fs-xs), calc(var(--size) * 0.36));
		color: var(--text-md);
		letter-spacing: 0.02em;
	}
</style>
