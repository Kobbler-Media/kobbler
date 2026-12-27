<script lang="ts">
	/** A question in the corner with two answers. The first one can count down. */
	let {
		label,
		title,
		detail,
		art,
		yes,
		no,
		countdown,
		seconds,
		counts = 'yes',
		onyes,
		onno
	}: {
		label: string;
		title: string;
		detail: string;
		art: string | null;
		yes: string;
		no: string;
		/** What is left of it, or null when nothing will happen by itself. */
		countdown: number | null;
		seconds: number;
		/** The answer it counts down to. */
		counts?: 'yes' | 'no';
		onyes: () => void;
		onno: () => void;
	} = $props();
</script>

{#snippet count(which: 'yes' | 'no')}
	{#if countdown !== null && counts === which}
		<span class="left">{countdown}</span>
		<i style:animation-duration="{seconds}s"></i>
	{/if}
{/snippet}

<div class="card" role="dialog" aria-label={label}>
	<div class="what">
		{#if art}<img src={art} alt="" />{/if}
		<div>
			<small>{label}</small>
			<b>{title}</b>
			{#if detail}<small>{detail}</small>{/if}
		</div>
	</div>
	<div class="answers">
		<button class="yes" onclick={onyes}>{yes}{@render count('yes')}</button>
		<button onclick={onno}>{no}{@render count('no')}</button>
	</div>
</div>

<style>
	.card {
		width: 372px;
		max-width: 100%;
		padding: 12px;
		border-radius: 16px;
		background: var(--elev1);
	}
	.what {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.what > div {
		min-width: 0;
	}
	img {
		flex: none;
		width: 144px;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		border-radius: 8px;
	}
	b {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-size: 17px;
		font-weight: 650;
		line-height: 1.2;
	}
	small {
		display: block;
		color: var(--text-md);
		font-size: 14px;
	}
	.answers {
		display: flex;
		gap: 6px;
		margin-top: 12px;
	}
	button {
		position: relative;
		display: inline-flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		gap: 9px;
		min-height: 48px;
		overflow: hidden;
		padding: 0 10px;
		border-radius: var(--pill);
		background: #5a5245;
		font-size: 16px;
		font-weight: 600;
		white-space: nowrap;
	}
	.yes {
		background: var(--text-hi);
		color: #1b1812;
	}
	.left {
		/* Room for two digits, so the words hold still as the count reaches 9. */
		min-width: 2ch;
		text-align: left;
		font-variant-numeric: tabular-nums;
		opacity: 0.7;
	}
	i {
		position: absolute;
		bottom: 0;
		left: 0;
		width: 100%;
		height: 4px;
		transform-origin: left;
		background: #b8822a;
		animation: fill linear both;
	}
	@keyframes fill {
		from {
			transform: scaleX(0);
		}
	}
	:global(.phone) .card {
		width: 330px;
		padding: 10px;
	}
	:global(.phone) img {
		width: 104px;
	}
	:global(.phone) b {
		font-size: 15px;
	}
	:global(.phone) small {
		font-size: 13px;
	}
	:global(.phone) .answers {
		margin-top: 8px;
	}
	:global(.phone) button {
		font-size: 14.5px;
	}
	@media (prefers-reduced-motion: reduce) {
		i {
			display: none;
		}
	}
</style>
