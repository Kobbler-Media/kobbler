<script lang="ts">
	import * as api from '#lib/api/index.js';
	import { Avatar, toasts, errorText } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { squareCrop } from './profile.js';

	let name = $state(auth.me?.display_name ?? '');
	let busy = $state(false);
	let nameError = $state('');
	let avatarError = $state('');
	let input = $state<HTMLInputElement>();

	async function toJpeg(file: File): Promise<Blob> {
		const bmp = await createImageBitmap(file);
		const { sx, sy, size } = squareCrop(bmp.width, bmp.height);
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 256;
		canvas.getContext('2d')!.drawImage(bmp, sx, sy, size, size, 0, 0, 256, 256);
		bmp.close();
		return new Promise((ok, fail) =>
			canvas.toBlob(
				(b) => (b ? ok(b) : fail(new Error('Could not read that image.'))),
				'image/jpeg',
				0.88
			)
		);
	}

	async function pick(e: Event) {
		const el = e.currentTarget as HTMLInputElement;
		const file = el.files?.[0];
		el.value = '';
		if (!file) return;
		busy = true;
		avatarError = '';
		try {
			await api.uploadMyAvatar(await toJpeg(file));
			await auth.refresh();
			toasts.show('Picture updated');
		} catch (err) {
			avatarError = errorText(err, 'Upload failed.');
		} finally {
			busy = false;
		}
	}

	async function removeAvatar() {
		busy = true;
		avatarError = '';
		try {
			await api.deleteMyAvatar();
			await auth.refresh();
			toasts.show('Picture removed');
		} catch (err) {
			avatarError = errorText(err, 'Could not remove it.');
		} finally {
			busy = false;
		}
	}

	async function saveName(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		nameError = '';
		try {
			await api.updateMyDisplayName(name.trim());
			await auth.refresh();
			toasts.show(name.trim() ? 'Name saved' : 'Name cleared');
		} catch (err) {
			nameError = errorText(err, 'Could not save.');
		} finally {
			busy = false;
		}
	}
</script>

<div class="acct">
	<div class="pic">
		<Avatar name={auth.name} src={auth.me?.avatar_url} size={96} />
		<div class="btns">
			<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => input?.click()}>
				{auth.me?.avatar_url ? 'Change picture' : 'Add a picture'}
			</button>
			{#if auth.me?.avatar_url}<button
					class="btn btn-quiet btn-sm"
					disabled={busy}
					onclick={removeAvatar}
				>
					Remove
				</button>{/if}
		</div>
		<input
			bind:this={input}
			class="sr-only"
			type="file"
			accept="image/jpeg,image/png,image/webp"
			onchange={pick}
		/>
		{#if avatarError}<p class="err" role="alert">{avatarError}</p>{/if}
	</div>
	<form onsubmit={saveName}>
		<label>
			Display name <input
				class="input"
				bind:value={name}
				maxlength="64"
				placeholder={auth.me?.email.split('@')[0]}
			/>
		</label>
		{#if nameError}<p class="err" role="alert">{nameError}</p>{/if}
		<button class="btn btn-quiet" disabled={busy || name.trim() === (auth.me?.display_name ?? '')}>
			Save name
		</button>
		<dl>
			<dt>Email</dt>
			<dd>{auth.me?.email}</dd>
			<dt>Role</dt>
			<dd>{auth.roleLabel}</dd>
		</dl>
	</form>
</div>

<style>
	.acct {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 24px;
		align-items: start;
	}
	@media (max-width: 559px) {
		.acct {
			grid-template-columns: 1fr;
		}
	}
	.pic {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.btns {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		justify-content: center;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 4px 16px;
		margin: 6px 0 0;
		font-size: var(--fs-sm);
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
