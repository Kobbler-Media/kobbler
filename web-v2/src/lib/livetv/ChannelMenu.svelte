<script lang="ts">
	import { Menu } from '@koblibs/ui';
	import { route } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { nowAndNext, type GuideChannel, type GuideProgramme } from './guide.js';
	import { watchChannelHref } from './links.js';
	import { shownName } from './mark.js';

	let {
		channel,
		programmes,
		now,
		favourite,
		onClose,
		onfavourite,
		onrecord,
		onrename,
		onhide
	}: {
		channel: GuideChannel;
		programmes: GuideProgramme[];
		now: number;
		favourite: boolean;
		onClose: () => void;
		onfavourite: () => void;
		onrecord: (p: GuideProgramme) => void;
		onrename: () => void;
		onhide: () => void;
	} = $props();

	const on = $derived(nowAndNext(programmes, now).now);
	const tuner = $derived(channel.source === 'tuner');
	// The server lets contributors curate IPTV, but keeps the antenna line-up to admins.
	const curate = $derived(tuner ? auth.isAdmin : auth.canManage);
</script>

<Menu open {onClose} label="Actions for {channel.name}" width="250px" align="start">
	<a role="menuitem" href={watchChannelHref(channel.source, channel.id)}>
		Watch {shownName(channel)}
	</a>
	{#if curate || !tuner}
		<button role="menuitem" onclick={onfavourite}>
			{favourite ? 'Remove from favourites' : 'Add to favourites'}
		</button>
	{/if}
	{#if auth.canManage && on && !on.recording}
		<button role="menuitem" onclick={() => onrecord(on)}>Record what's on now</button>
	{/if}
	{#if !tuner}
		<a role="menuitem" href={route('/livetv/iptv/[id]', { id: channel.id })}>
			Schedule and sources
		</a>
	{/if}
	{#if curate}
		<hr />
		<button role="menuitem" onclick={onrename}>Rename…</button>
		<button role="menuitem" onclick={onhide}>Hide channel</button>
	{/if}
</Menu>
