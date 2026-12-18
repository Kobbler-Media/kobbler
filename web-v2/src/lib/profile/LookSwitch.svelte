<script lang="ts">
	import { switchLook } from '#lib/shell/look.js';
</script>

<div class="row">
	<p class="muted">
		You're using the new look. The classic one has everything too, if you need something from it.
	</p>
	<button class="btn btn-quiet" onclick={() => switchLook('classic')}>
		Switch to the classic look
	</button>
</div>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px 24px;
	}
	p {
		margin: 0;
		flex: 1 1 16rem;
	}
</style>
