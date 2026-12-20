<script lang="ts">
	import SectionCard from '#lib/settings/SectionCard.svelte';

	let { data } = $props();
	const group = $derived(data.group);
</script>

<svelte:head><title>{group.label} · Settings · kobbler</title></svelte:head>

<header class="page-head">
	<div>
		<h1>{group.label}</h1>
		<p class="muted">{group.help}</p>
	</div>
</header>
<div class="cards">
	{#each group.sections as s (s.id)}<SectionCard group={group.id} section={s} />{/each}
</div>

<style>
	.page-head {
		margin-bottom: 16px;
	}
	.cards {
		columns: 3 440px;
		column-gap: 12px;
		max-width: 1800px;
	}
	@media (max-width: 699px) {
		.page-head {
			display: none;
		}
	}
</style>
