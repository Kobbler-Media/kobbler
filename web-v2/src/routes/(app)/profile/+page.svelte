<script lang="ts">
	import { ManageCard, flash } from '@koblibs/ui';
	import ProfileAccount from '#lib/manage/ProfileAccount.svelte';
	import ProfileSecurity from '#lib/manage/ProfileSecurity.svelte';
	import ProfileNotifications from '#lib/manage/ProfileNotifications.svelte';
	import LinkApp from '#lib/manage/LinkApp.svelte';
	import LookSwitch from '#lib/profile/LookSwitch.svelte';
	import Sessions from '#lib/manage/Sessions.svelte';
	import PushToggle from '#lib/profile/PushToggle.svelte';
	import ReadingTrackers from '#lib/profile/ReadingTrackers.svelte';
	import YourDevices from '#lib/profile/YourDevices.svelte';
	import VoicePresets from '#lib/settings/audio/voices/VoicePresets.svelte';
	import MemorySection from '#lib/settings/notifications/MemorySection.svelte';
	import { link } from '#lib/shell/link.js';
	import { page } from '$app/state';

	let { data } = $props();

	$effect(() => {
		const id = page.url.searchParams.get('find');
		const el = id && document.getElementById(`section-${id}`);
		if (el) return flash(el);
	});
</script>

<svelte:head><title>Your profile · kobbler</title></svelte:head>

<div class="page narrow">
	<header class="page-head"><h1>Your profile</h1></header>
	<div class="stack">
		<ManageCard id="you" title="You"><ProfileAccount /></ManageCard>
		<ManageCard id="look" title="Look"><LookSwitch /></ManageCard>
		<ManageCard id="security" title="Password and PIN"><ProfileSecurity /></ManageCard>
		<ManageCard id="alerts" title="Notifications">
			<PushToggle /><ProfileNotifications initial={data.prefs} />
		</ManageCard>
		<ManageCard id="history" title="Watch history">
			<div class="line">
				<p class="muted">
					See what For you learns from, leave titles out, or bring in what you watched on Stremio.
				</p>
				<a class="btn btn-quiet btn-sm" href={link('/profile/history')}>Open</a>
			</div>
		</ManageCard>
		<ManageCard id="readers" title="Your e-readers">
			{#if data.devices.ok}<YourDevices devices={data.devices.value} />{:else}<p
					class="err"
					role="alert"
				>
					{data.devices.error}
				</p>{/if}
		</ManageCard>
		<ManageCard id="trackers" title="Reading trackers">
			<ReadingTrackers initial={data.trackers} />
		</ManageCard>
		{#if data.presets.ok}<VoicePresets
				presets={data.presets.value}
				activeId={data.activeId}
				status={data.tts}
			/>{/if}
		{#if data.memory.ok}<MemorySection memory={data.memory.value} people={data.people} />{/if}
		<ManageCard id="link" title="Link an app"><LinkApp /></ManageCard>
		<ManageCard id="signedin" title="Signed-in devices">
			<Sessions initial={data.sessions} />
		</ManageCard>
	</div>
</div>

<style>
	.narrow {
		max-width: 1000px;
	}
	.line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px 24px;
		flex-wrap: wrap;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
