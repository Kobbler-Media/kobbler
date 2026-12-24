<script lang="ts">
	import { Switch, toasts } from '@koblibs/ui';
	import { SECTION_IDS, SECTIONS, type SectionId } from '#lib/shell/menu.js';
	import { ENTRIES } from '#lib/shell/nav.js';
	import { serverConfig } from '../config.svelte.js';
	import { ABOUT, toggled, warning } from './sections.js';

	const off = $derived(serverConfig.value.disabled_sections);
	let busy = $state<SectionId | null>(null);

	async function turn(id: SectionId, on: boolean) {
		busy = id;
		try {
			const ask = on ? null : await warning(id, SECTIONS[id]);
			if (ask && !confirm(ask)) return;
			await serverConfig.save({ disabled_sections: toggled(off, id, on) });
		} catch (e) {
			toasts.error(`Could not turn ${SECTIONS[id]} ${on ? 'on' : 'off'}`, e);
		} finally {
			busy = null;
		}
	}
</script>

<ul>
	{#each SECTION_IDS as id (id)}
		{const Icon = $derived(ENTRIES[id].icon)}
		<li>
			<Icon size={22} strokeWidth={1.8} aria-hidden="true" />
			<span class="text">
				<span class="label">{SECTIONS[id]}</span>
				<span class="help">{ABOUT[id]}</span>
			</span>
			<Switch
				checked={!off.includes(id)}
				label={SECTIONS[id]}
				disabled={busy !== null}
				onchange={(on) => turn(id, on)}
			/>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 64px;
		padding: 8px 0;
		color: var(--text-lo);
	}
	li + li {
		border-top: 1px solid var(--line-soft);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.label {
		font-weight: 650;
		color: var(--text-hi);
	}
	.help {
		font-size: var(--fs-sm);
	}
</style>
