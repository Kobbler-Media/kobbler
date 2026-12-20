<script lang="ts">
	import { switchLook } from '#lib/shell/look.js';
</script>

<div class="row">
	<p class="muted">You're using the new look.</p>
	<button class="btn btn-quiet btn-sm" onclick={() => switchLook('classic')}>
		Use the classic look
	</button>
</div>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		margin-top: 16px;
		padding-top: 12px;
		border-top: 1px solid var(--line-soft);
	}
	p {
		margin: 0;
	}
</style>
