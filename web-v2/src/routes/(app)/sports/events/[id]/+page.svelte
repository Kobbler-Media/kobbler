<script lang="ts">
	import { SPORT } from '#lib/sports/kind.js';
	import EpisodePage from '#lib/tv/EpisodePage.svelte';

	let { data } = $props();
</script>

<EpisodePage {data} kind={SPORT} />
