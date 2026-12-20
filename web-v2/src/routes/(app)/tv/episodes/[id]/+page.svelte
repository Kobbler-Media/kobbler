<script lang="ts">
	import { TV } from '#lib/tv/kind.js';
	import EpisodePage from '#lib/tv/EpisodePage.svelte';

	let { data } = $props();
</script>

<EpisodePage {data} kind={TV} />
