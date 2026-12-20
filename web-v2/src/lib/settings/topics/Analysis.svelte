<script lang="ts">
	import type { getVisionHealth } from '#lib/api/media-roots.js';
	import AnalysisActions from '../analysis/AnalysisActions.svelte';
	import StatusRow from '../analysis/StatusRow.svelte';
	import { visionLine } from '../analysis/status.js';
	import { serverConfig } from '../config.svelte.js';
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { vision }: { vision: Awaited<ReturnType<typeof getVisionHealth>> } = $props();
</script>

<TopicPage id="analysis">
	<StatusRow label="Image analysis" line={visionLine(vision)} />
	<Fields id="analysis" />
	<AnalysisActions detectOn={serverConfig.value.skip_detect_mode !== 'off'} />
</TopicPage>
