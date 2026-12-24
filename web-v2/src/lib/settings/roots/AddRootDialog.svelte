<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Modal, toasts, Switch, errorText } from '@koblibs/ui';
	import FolderOpen from '@lucide/svelte/icons/folder-open';
	import { ApiError } from '#lib/api/client.js';
	import {
		createMediaRoot,
		detectMediaType,
		type DetectMediaTypeResponse
	} from '#lib/api/media-roots.js';
	import FolderBrowser from './FolderBrowser.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { detectHint, folderName, typeLabel, typesFor, type MediaType } from './roots.js';

	let { onclose }: { onclose: () => void } = $props();

	let path = $state('');
	let name = $state('');
	let type = $state<MediaType>(typesFor(auth.offered)[0]?.value ?? 'movie');
	let autoAdd = $state(true);
	let sidecars = $state(true);
	let images = $state(true);
	let isDefault = $state(false);
	let browsing = $state(false);
	let detection = $state<DetectMediaTypeResponse | null>(null);
	let detecting = $state(false);
	let detectError = $state('');
	let pathError = $state('');
	let error = $state('');
	let saving = $state(false);
	let lastDetected = '';

	async function detect(p: string) {
		p = p.trim();
		if (!p || p === lastDetected) return;
		lastDetected = p;
		detecting = true;
		detectError = '';
		detection = null;
		try {
			const r = await detectMediaType(p);
			if (lastDetected !== p) return;
			detection = r;
			if (r.suggested_type) type = r.suggested_type;
		} catch (e) {
			if (lastDetected === p) detectError = errorText(e, 'Could not read that folder.');
		} finally {
			if (lastDetected === p) detecting = false;
		}
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		pathError = '';
		error = '';
		if (!path.trim()) {
			pathError = 'Choose a folder.';
			return;
		}
		saving = true;
		try {
			const root = await createMediaRoot({
				path: path.trim(),
				name: name.trim() || undefined,
				media_type: type,
				auto_add: autoAdd,
				write_sidecars: sidecars,
				write_images: images,
				is_default: isDefault
			});
			await invalidateAll();
			toasts.show(`Added ${root.name || folderName(path)}. The first scan has started.`);
			onclose();
		} catch (err) {
			if (err instanceof ApiError && [400, 409, 422].includes(err.status)) pathError = err.message;
			else error = errorText(err, 'Could not add the folder.');
		} finally {
			saving = false;
		}
	}
</script>

<Modal title="Add a media folder" onClose={onclose} width="560px" sheet>
	<form id="add-root" class="form" onsubmit={submit}>
		<div class="field">
			<label class="label" for="root-path">Folder</label>
			<span class="help">Where the files live on the server.</span>
			<span class="pathrow">
				<input
					id="root-path"
					class="input"
					placeholder="/media/movies"
					autocomplete="off"
					spellcheck="false"
					bind:value={path}
					onchange={() => detect(path)}
				/>
				<button type="button" class="btn btn-quiet" onclick={() => (browsing = true)}>
					<FolderOpen size={18} /> Browse
				</button>
			</span>
			{#if pathError}<span class="err" role="alert">{pathError}</span>{/if}
		</div>
		<div class="field">
			<label class="label" for="root-type">What it holds</label>
			<select id="root-type" class="select" bind:value={type}>
				{#each typesFor(auth.offered) as m (m.value)}<option value={m.value}>
						{m.label}
					</option>{/each}
			</select>
			<span class="help" role="status">
				{#if detecting}Looking inside the folder…{:else if detectError}{detectError}{:else}{detectHint(
						detection
					)}{/if}
			</span>
		</div>
		<div class="field">
			<label class="label" for="root-name">Name</label>
			<input
				id="root-name"
				class="input"
				placeholder={folderName(path) || typeLabel(type)}
				bind:value={name}
			/>
		</div>
		<div class="row">
			<span>
				<span class="label">Add new finds automatically</span><span class="help">
					Off sends them to review first.
				</span>
			</span>
			<Switch
				checked={autoAdd}
				label="Add new finds automatically"
				onchange={(v) => (autoAdd = v)}
			/>
		</div>
		<div class="row">
			<span>
				<span class="label">Write sidecar files</span><span class="help">
					NFO and metadata files other media apps can read.
				</span>
			</span>
			<Switch checked={sidecars} label="Write sidecar files" onchange={(v) => (sidecars = v)} />
		</div>
		<div class="row">
			<span>
				<span class="label">Save artwork in the folder</span><span class="help">
					Posters and backgrounds next to the files.
				</span>
			</span>
			<Switch checked={images} label="Save artwork in the folder" onchange={(v) => (images = v)} />
		</div>
		<div class="row">
			<span>
				<span class="label">Default for {typeLabel(type).toLowerCase()}</span><span class="help">
					New downloads of this type land here.
				</span>
			</span>
			<Switch
				checked={isDefault}
				label="Default folder for this type"
				onchange={(v) => (isDefault = v)}
			/>
		</div>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</form>
	{#snippet footer()}
		<button type="button" class="btn btn-quiet" onclick={onclose} disabled={saving}>Cancel</button>
		<button type="submit" form="add-root" class="btn btn-primary" disabled={saving}>
			{saving ? 'Adding…' : 'Add folder'}
		</button>
	{/snippet}
</Modal>

{#if browsing}
	<FolderBrowser
		path={path.trim() || undefined}
		oncancel={() => (browsing = false)}
		onpick={(p) => {
			browsing = false;
			path = p;
			void detect(p);
		}}
	/>
{/if}

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 8px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.label {
		display: block;
		font-weight: 600;
	}
	.help {
		display: block;
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.help:empty {
		display: none;
	}
	.pathrow {
		display: flex;
		gap: 8px;
	}
	.pathrow .input {
		flex: 1;
		min-width: 0;
	}
	.pathrow .btn {
		flex: none;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 48px;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
