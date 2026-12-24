<script lang="ts">
	import SectionSwitches from '#lib/settings/sections/SectionSwitches.svelte';
	import TopicPage from '#lib/settings/TopicPage.svelte';
</script>

<div class="narrow"><TopicPage id="sections"><SectionSwitches /></TopicPage></div>

<style>
	.narrow {
		max-width: 900px;
	}
</style>
