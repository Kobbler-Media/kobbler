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

	async function saveName() {
		if (name.trim() === (auth.me?.display_name ?? '')) return;
		busy = true;
		nameError = '';
		try {
			await api.updateMyDisplayName(name.trim());
			await auth.refresh();
			toasts.show(name.trim() ? 'Name saved' : 'Name cleared');
		} catch (err) {
			nameError = errorText(err, 'Could not save your name, so it was put back.');
			name = auth.me?.display_name ?? '';
		} finally {
			busy = false;
		}
	}
</script>

<div class="acct">
	<div class="pic">
		<Avatar name={auth.name} src={auth.me?.avatar_url} size={72} />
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
	<div class="who">
		<label>
			Name
			<input
				class="input"
				bind:value={name}
				maxlength="64"
				placeholder={auth.me?.email.split('@')[0]}
				onblur={saveName}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
			/>
		</label>
		{#if nameError}<p class="err" role="alert">{nameError}</p>{/if}
		<p class="muted">{auth.me?.email} · {auth.roleLabel}</p>
	</div>
</div>

<style>
	.acct {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 24px;
		align-items: start;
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
	.who {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.muted {
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
