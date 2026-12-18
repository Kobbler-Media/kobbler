<script lang="ts">
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import X from '@lucide/svelte/icons/x';
	import { Avatar, toasts } from '@koblibs/ui';
	import Segmented from '#lib/manage/Segmented.svelte';
	import PersonPicker from '../PersonPicker.svelte';
	import { DEPARTMENTS, moveRow, type CastRow, type CrewRow } from '../castEdit.js';

	let {
		castList = $bindable(),
		crewList = $bindable()
	}: { castList: CastRow[]; crewList: CrewRow[] } = $props();
	let tab = $state('cast');
</script>

<div class="credits">
	<div>
		<Segmented
			label="Credits"
			options={[
				{ id: 'cast', label: 'Cast', count: castList.length },
				{ id: 'crew', label: 'Crew', count: crewList.length }
			]}
			value={tab}
			onchange={(id) => (tab = id)}
		/>
	</div>

	{#if tab === 'cast'}
		<div>
			<PersonPicker
				label="Add someone to the cast"
				onpick={(p) =>
					castList.some((r) => r.person_id === p.person_id)
						? toasts.show(`${p.name} is already in the cast`)
						: (castList = [...castList, { ...p, character: '' }])}
			/>
		</div>
		{#if castList.length === 0}<p class="muted">No cast yet.</p>{/if}
		<ol class="rows">
			{#each castList as r, i (i)}
				<li>
					<Avatar name={r.name} src={r.image} size={40} />
					<span class="who">{r.name}</span>
					<input
						class="input role"
						bind:value={r.character}
						placeholder="Character"
						aria-label="Character played by {r.name}"
					/>
					<span class="tools">
						<button
							type="button"
							class="icon-btn"
							aria-label="Move {r.name} up"
							disabled={i === 0}
							onclick={() => (castList = moveRow(castList, i, -1))}
						>
							<ArrowUp size={18} />
						</button>
						<button
							type="button"
							class="icon-btn"
							aria-label="Move {r.name} down"
							disabled={i === castList.length - 1}
							onclick={() => (castList = moveRow(castList, i, 1))}
						>
							<ArrowDown size={18} />
						</button>
						<button
							type="button"
							class="icon-btn"
							aria-label="Remove {r.name}"
							onclick={() => (castList = castList.filter((_, j) => j !== i))}
						>
							<X size={18} />
						</button>
					</span>
				</li>
			{/each}
		</ol>
	{:else}
		<div>
			<PersonPicker
				label="Add someone to the crew"
				onpick={(p) => (crewList = [...crewList, { ...p, department: 'Directing', job: '' }])}
			/>
		</div>
		{#if crewList.length === 0}<p class="muted">No crew yet.</p>{/if}
		<ul class="rows">
			{#each crewList as r, i (i)}
				<li>
					<Avatar name={r.name} src={r.image} size={40} />
					<span class="who">{r.name}</span>
					<span class="role crew">
						<select class="select" bind:value={r.department} aria-label="Department for {r.name}">
							{#each DEPARTMENTS.includes(r.department) ? DEPARTMENTS : [r.department, ...DEPARTMENTS] as d (d)}<option
									value={d}
								>
									{d}
								</option>{/each}
						</select>
						<input
							class="input"
							bind:value={r.job}
							placeholder="Job, like Director"
							aria-label="Job for {r.name}"
							required
						/>
					</span>
					<span class="tools">
						<button
							type="button"
							class="icon-btn"
							aria-label="Remove {r.name}"
							onclick={() => (crewList = crewList.filter((_, j) => j !== i))}
						>
							<X size={18} />
						</button>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.credits {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.rows li {
		display: grid;
		grid-template-columns: 40px minmax(0, 1fr) minmax(0, 1.4fr) auto;
		align-items: center;
		gap: 12px;
		padding: 6px 8px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.who {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.crew {
		display: flex;
		gap: 8px;
	}
	.crew .select {
		width: auto;
		max-width: 50%;
	}
	.tools {
		display: flex;
	}
	.icon-btn:disabled {
		opacity: 0.35;
	}
	@media (max-width: 600px) {
		.rows li {
			grid-template-columns: 40px minmax(0, 1fr) auto;
			grid-template-areas: 'pic who tools' 'role role role';
		}
		.rows li > :global(:first-child) {
			grid-area: pic;
		}
		.who {
			grid-area: who;
		}
		.role {
			grid-area: role;
		}
		.tools {
			grid-area: tools;
		}
	}
</style>
