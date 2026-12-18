<script lang="ts">
	import { goto } from '$app/navigation';
	import { onDestroy, untrack } from 'svelte';
	import { InfiniteScroll, toasts } from '@koblibs/ui';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import NewPersonSheet from '#lib/library/NewPersonSheet.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import Art from '#lib/ui/Art.svelte';
	import { listPeople, type PersonListItem } from '#lib/api/index.js';
	import { PAGE_SIZE, mergePage } from '#lib/library/movieList.js';
	import { link, route } from '#lib/shell/link.js';

	let { data } = $props();

	let items = $state<PersonListItem[]>([]);
	let next = $state<string | null>(null);
	let total = $state<number | undefined>();
	let loading = $state(false);
	// Seeded once: re-seeding on every load would eat keys typed while the last search was in flight.
	let text = $state(untrack(() => data.q));
	let adding = $state(false);

	$effect(() => {
		items = data.page.items;
		next = data.page.next_cursor;
		total = data.page.total_count;
	});

	let typing: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(typing));
	function onInput() {
		clearTimeout(typing);
		typing = setTimeout(
			() => goto(link('/people', { q: text.trim() || undefined }), { replace: true, reset: false }),
			300
		);
	}

	async function more() {
		loading = true;
		try {
			// Search pages by offset, the plain list by cursor (api/src/routes/admin/people.rs).
			const r = data.q
				? await listPeople({ q: data.q, limit: PAGE_SIZE, search_offset: items.length })
				: await listPeople({ limit: PAGE_SIZE, cursor: next ?? undefined });
			items = mergePage(items, r.items, 'append');
			next = r.next_cursor;
		} catch (e) {
			toasts.error('Could not load more people', e);
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head><title>People · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head">
		<div>
			<h1>People</h1>
			{#if total != null}<p class="muted">{total} {total === 1 ? 'person' : 'people'}</p>{/if}
		</div>
		<div class="list-tools">
			<label class="list-search">
				<Search size={18} aria-hidden="true" />
				<input
					class="input"
					type="search"
					placeholder="Search people"
					aria-label="Search people"
					bind:value={text}
					oninput={onInput}
				/>
			</label>
			{#if auth.canManage}<button class="btn btn-primary" onclick={() => (adding = true)}>
					<Plus size={18} /> Add a person
				</button>{/if}
		</div>
	</header>

	{#if items.length}
		<ul class="grid">
			{#each items as p (p.id)}
				<li>
					<a href={route('/people/[id]', { id: p.id })}>
						<span class="ph">
							<Art src={p.image_url} alt="" ratio="3 / 4" seed={p.name} position="50% 20%" />
						</span>
						<strong>{p.name}</strong>
					</a>
				</li>
			{/each}
		</ul>
		<InfiniteScroll hasMore={!!next} {loading} onLoadMore={more} />
	{:else}
		<p class="empty">
			{data.q
				? `Nobody matches "${data.q}".`
				: 'No people yet. They arrive with the cast and crew of your movies and shows.'}
		</p>
	{/if}
</div>

{#if adding}<NewPersonSheet onClose={() => (adding = false)} />{/if}

<style>
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(108px, 9vw, 168px), 1fr));
		gap: 20px 16px;
	}
	a {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.ph {
		display: block;
		border-radius: var(--r2);
		overflow: hidden;
	}
	strong {
		font-size: var(--fs-sm);
		font-weight: 650;
	}
	a:hover strong {
		color: var(--action);
	}
</style>
