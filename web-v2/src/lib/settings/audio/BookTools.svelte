<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import {
		bulkChapterDetect,
		bulkEbookExtract,
		bulkRedetectChapters,
		kepubifySynced,
		repairAudiobookChapters,
		repairEbooks
	} from '#lib/api/audiobooks.js';
	import { link } from '#lib/shell/link.js';
	import { ActionRow, SectionCard, SettingRow } from '@koblibs/ui';
	import { kepubLine, queuedLine, SWEEP_LINE } from './tools.js';
</script>

<SectionCard {...section('tools')}>
	<ActionRow
		label="Find chapters from transcripts"
		help="Looks for spoken chapter headings in every transcribed audiobook."
		button="Detect"
		run={async () => queuedLine((await bulkChapterDetect()).queued, 'chapter detection')}
	/>
	<ActionRow
		label="Find chapters from silences"
		help="Re-runs silence detection on audiobooks whose chapters were guessed."
		button="Re-detect"
		run={async () => queuedLine((await bulkRedetectChapters()).queued, 'chapter re-detection')}
	/>
	<ActionRow
		label="Extract ebook text"
		help="Reads the text out of ebooks that have none stored, for search and read-along."
		button="Extract"
		run={async () => queuedLine((await bulkEbookExtract()).queued, 'text extraction')}
	/>
	<ActionRow
		label="Repair converted ebooks"
		help="Checks every converted ebook and makes the damaged ones again."
		button="Repair"
		confirm={{
			title: 'Repair converted ebooks?',
			message:
				'Damaged converted ebooks are made again from their source files. Synced devices may download them again.'
		}}
		run={async () => (await repairEbooks(), SWEEP_LINE)}
	/>
	<ActionRow
		label="Repair audiobooks"
		help="Files away duplicate editions and rewrites chapters that come out different."
		button="Repair"
		confirm={{
			title: 'Repair audiobooks?',
			message:
				'Duplicate editions are filed away and chapter lists that come out different are rewritten.'
		}}
		run={async () => (await repairAudiobookChapters(), SWEEP_LINE)}
	/>
	<ActionRow
		label="Build KEPUBs for synced books"
		help="Kobo reads KEPUB best. Runs the scheduled check now."
		button="Build"
		confirm={{
			title: 'Build missing KEPUBs?',
			message: 'Books that get a new KEPUB download again on every Kobo they are synced to.'
		}}
		run={async () => kepubLine((await kepubifySynced()).outstanding)}
	/>
	<SettingRow label="Results" help="What each job found and changed.">
		<a class="btn btn-quiet btn-sm" href={link('/manage/activity')}>Open Activity</a>
	</SettingRow>
</SectionCard>
