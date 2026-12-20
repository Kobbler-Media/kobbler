<script lang="ts">
	import { SPORT } from '#lib/sports/kind.js';
	import SeasonPage from '#lib/tv/SeasonPage.svelte';

	let { data } = $props();
</script>

<SeasonPage {data} kind={SPORT} />
