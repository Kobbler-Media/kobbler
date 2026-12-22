<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { invalidateAll } from '$app/navigation';
	import Art from '#lib/ui/Art.svelte';
	import { toasts } from '@koblibs/ui';
	import type { ArtSlot, Match } from './adapter.js';
	import type { Values } from './sources.js';

	let {
		slots,
		matches,
		form = $bindable(),
		loading
	}: { slots: ArtSlot[]; matches: Match[]; form: Values; loading: boolean } = $props();

	let slotKey = $state('');
	let busy = $state(false);
	let bust = $state(0);
	const slot = $derived(slots.find((s) => s.key === slotKey) ?? slots[0]);
	const fresh = (url: string | null) =>
		url && bust ? `${url}${url.includes('?') ? '&' : '?'}v=${bust}` : url;

	function choices(s: ArtSlot): { url: string; from: string }[] {
		const out: { url: string; from: string }[] = s.current
			? [{ url: s.current, from: 'Yours' }]
			: [];
		for (const m of matches)
			for (const url of m.images[s.key] ?? [])
				if (!out.some((o) => o.url === url)) out.push({ url, from: m.label });
		return out;
	}
	const count = (s: ArtSlot) => choices(s).filter((c) => c.url !== s.current).length;

	async function upload(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		busy = true;
		try {
			await slot.upload(file);
			bust = Date.now();
			form = { ...form, [slot.key]: slot.current };
			toasts.show(`${slot.label} updated`);
			await invalidateAll();
		} catch (err) {
			toasts.error(`Could not upload the ${slot.label.toLowerCase()}`, err);
		} finally {
			busy = false;
		}
	}
</script>

<div class="art">
	<div class="slots" role="radiogroup" aria-label="Artwork">
		{#each slots as s (s.key)}
			{const url = $derived(form[s.key] as string | null)}
			<button
				type="button"
				class="slot"
				role="radio"
				aria-checked={s.key === slot.key}
				onclick={() => (slotKey = s.key)}
			>
				<span class="label">{s.label}</span>
				<span class={['thumb', { empty: !url }]} style:aspect-ratio={s.ratio}>
					{#if url}<Art
							src={url === s.current ? fresh(url) : url}
							ratio={s.ratio}
							fit={s.fit}
							seed={s.label}
							alt=""
						/>{:else}Empty{/if}
				</span>
				<span class="muted small">
					{loading ? 'Looking…' : count(s) ? `${count(s)} to choose from` : 'None found yet'}
				</span>
			</button>
		{/each}
	</div>

	<section class="pick" aria-labelledby="art-pick-h">
		<div class="pick-head">
			<h3 id="art-pick-h">Pick a {slot.label.toLowerCase()}</h3>
			<label class={['btn btn-quiet btn-sm upload', { busy }]}>
				{busy ? 'Uploading…' : 'Upload your own'}
				<input type="file" accept="image/*" class="sr-only" disabled={busy} onchange={upload} />
			</label>
		</div>
		{#if choices(slot).length}
			<div class="alts" role="radiogroup" aria-label="{slot.label} choices">
				{#each choices(slot) as c (c.url)}
					{const on = $derived(form[slot.key] === c.url)}
					<button
						type="button"
						class={['alt', { wide: slot.ratio !== '2 / 3' && slot.ratio !== '1 / 1' }]}
						role="radio"
						aria-checked={on}
						onclick={() => (form = { ...form, [slot.key]: c.url })}
					>
						<span class="frame">
							<Art
								src={c.url === slot.current ? fresh(c.url) : c.url}
								ratio={slot.ratio}
								fit={slot.fit}
								seed={slot.label}
								alt=""
							/>
						</span>
						<span class="from">
							{#if on}<Check size={14} strokeWidth={3} aria-hidden="true" />{/if}{c.from}
						</span>
					</button>
				{/each}
			</div>
		{:else}
			<p class="muted">
				None of the linked sources has one. Upload your own or link another source under Fill from
				sources.
			</p>
		{/if}
	</section>
</div>

<style>
	.art {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.slots {
		display: flex;
		gap: 12px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.slot {
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
		min-width: 168px;
		padding: 14px;
		border-radius: var(--r3);
		border: 1.5px solid var(--line-soft);
		background: var(--elev1);
		text-align: left;
	}
	.slot[aria-checked='true'] {
		border-color: var(--action);
		background: var(--elev2);
	}
	.label {
		font-weight: 650;
	}
	.thumb {
		display: grid;
		place-items: center;
		height: 84px;
		border-radius: var(--r1);
		overflow: hidden;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.thumb.empty {
		width: 84px;
		border: 1.5px dashed var(--line);
	}
	.thumb :global(*) {
		height: 100%;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.pick {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 18px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.pick-head {
		display: flex;
		align-items: center;
		gap: 12px;
		justify-content: space-between;
		flex-wrap: wrap;
	}
	h3 {
		margin: 0;
		font-size: var(--fs-lg);
	}
	.upload {
		cursor: pointer;
	}
	.upload:focus-within {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.busy {
		opacity: 0.6;
		pointer-events: none;
	}
	.alts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
		gap: 12px;
	}
	.alts:has(.wide) {
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
	}
	.alt {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 4px;
		border-radius: var(--r2);
		border: 2px solid transparent;
		text-align: left;
	}
	.alt[aria-checked='true'] {
		border-color: var(--action);
	}
	.frame {
		border-radius: var(--r1);
		overflow: hidden;
		background: var(--elev2);
	}
	.from {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 2px;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.alt[aria-checked='true'] .from {
		color: var(--action);
	}
</style>
