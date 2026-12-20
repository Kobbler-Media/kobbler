<script lang="ts">
	import { TV } from '#lib/tv/kind.js';
	import SeasonPage from '#lib/tv/SeasonPage.svelte';

	let { data } = $props();
</script>

<SeasonPage {data} kind={TV} />
