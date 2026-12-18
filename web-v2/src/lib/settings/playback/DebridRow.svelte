<script lang="ts">
	import { link } from '#lib/shell/link.js';
	import { SettingRow } from '@koblibs/ui';

	let { kobloadUrl }: { kobloadUrl: string | null } = $props();
</script>

{#if kobloadUrl}
	<SettingRow
		label="Debrid providers"
		help="Real-Debrid, AllDebrid, Premiumize and TorBox are set up in Kobload."
	>
		<a class="btn btn-quiet btn-sm" href={kobloadUrl} target="_blank" rel="noopener noreferrer">
			Open Kobload
		</a>
	</SettingRow>
{:else}
	<SettingRow
		label="Debrid providers"
		help="Debrid accounts live in Kobload. Connect Kobload first."
	>
		<a class="btn btn-quiet btn-sm" href={link('/settings/downloads')}>Connect Kobload</a>
	</SettingRow>
{/if}
