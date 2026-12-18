<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { updateSubtitleProvider, updateVideoMetadataProvider } from '#lib/api/providers.js';
	import { updateMetadataProvider } from '#lib/api/settings.js';
	import AnalysisActions from '#lib/settings/analysis/AnalysisActions.svelte';
	import StatusRow from '#lib/settings/analysis/StatusRow.svelte';
	import { visionLine } from '#lib/settings/analysis/status.js';
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import { SectionCard } from '@koblibs/ui';
	import MaintenanceSection from '#lib/settings/library/MaintenanceSection.svelte';
	import ProviderList from '#lib/settings/library/ProviderList.svelte';
	import StreamingServices from '#lib/settings/library/StreamingServices.svelte';
	import RootsSection from '#lib/settings/roots/RootsSection.svelte';

	let { data } = $props();
	const c = $derived(data.config);
</script>

<GroupPage id="library">
	<RootsSection roots={data.roots} />
	<ConfigSection id="watching" config={c} />
	<ConfigSection id="metadata" config={c}>
		{#snippet before()}
			<ProviderList
				heading="Books"
				providers={data.bookProviders}
				update={updateMetadataProvider}
				empty="No book providers are available."
			/>
			<ProviderList
				heading="Movies and TV"
				providers={data.videoProviders}
				update={updateVideoMetadataProvider}
				empty="No movie or TV providers are available."
			/>
		{/snippet}
	</ConfigSection>
	<ConfigSection id="analysis" config={c}>
		{#snippet before()}
			<StatusRow label="Image analysis" line={visionLine(data.vision)} />
		{/snippet}
		{#snippet after()}
			<AnalysisActions detectOn={c.skip_detect_mode !== 'off'} />
		{/snippet}
	</ConfigSection>
	<SectionCard {...section('subtitles')}>
		<ProviderList
			providers={data.subtitleProviders}
			update={updateSubtitleProvider}
			empty="No subtitle providers are available."
		/>
	</SectionCard>
	<ConfigSection id="discover" config={c} />
	<StreamingServices saved={c.discover_streaming_services ?? []} watch={data.watch} />
	<MaintenanceSection />
</GroupPage>
