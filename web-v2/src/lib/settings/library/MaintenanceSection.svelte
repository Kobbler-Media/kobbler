<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import {
		clearMetadataCache,
		triggerLibraryCleanup,
		triggerMetadataWriteAll
	} from '#lib/api/home.js';
	import { triggerSidecarRewrite } from '#lib/api/media-roots.js';
	import { ActionRow, SectionCard, advanced } from '@koblibs/ui';
	import { maintenanceResult } from './maintenance.js';
</script>

<SectionCard {...section('maintenance')}>
	<ActionRow
		label="Clear lookup cache"
		help="Forgets saved provider answers so the next lookup asks again."
		button="Clear cache"
		run={async () => maintenanceResult.cache(await clearMetadataCache())}
	/>
	<ActionRow
		label="Clean up library"
		help="Removes titles with no files and nothing wanted, plus leftover authors, series, people and files."
		button="Clean up"
		confirm={{
			title: 'Clean up the library?',
			message:
				'Books, movies and episodes with no files and no wanted entry are removed, with authors, series, genres and people nothing points to any more. Orphaned files in Kobbler storage are deleted.'
		}}
		run={async () =>
			maintenanceResult.job(
				'Cleanup started. It runs in the background.',
				await triggerLibraryCleanup(),
				advanced.on
			)}
	/>
	<ActionRow
		label="Write metadata into book files"
		help="Copies titles, authors and series from the library into every ebook file."
		button="Write to files"
		confirm={{
			title: 'Write metadata into every book file?',
			message:
				'Every ebook file is rewritten with what the library holds now. This can take a while on a big library.',
			confirmLabel: 'Write to files'
		}}
		run={async () => maintenanceResult.message(await triggerMetadataWriteAll())}
	/>
	<ActionRow
		label="Rewrite sidecar files"
		help="Regenerates NFO and metadata files next to your media. TV shows are refreshed first."
		button="Rewrite"
		run={async () =>
			maintenanceResult.job(
				'Sidecar rewrite started. It runs in the background.',
				await triggerSidecarRewrite(),
				advanced.on
			)}
	/>
</SectionCard>
