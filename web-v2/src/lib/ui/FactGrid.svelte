<script lang="ts">
	import type { Fact } from './facts.js';

	/** A title's facts, with its full text beside them when the hero had to cut it short. */
	let { facts, text }: { facts: Fact[]; text?: string | null } = $props();
	const long = $derived((text?.length ?? 0) > 260);
</script>

{#if facts.length || long}
	<div class={['about', { long }]}>
		{#if long}<p>{text}</p>{/if}
		<dl>
			{#each facts as f (f.label)}
				<div>
					<dt>{f.label}</dt>
					<dd>
						{#if typeof f.value === 'string'}{f.value}{:else}{#each f.value as l, i (l.href + i)}{#if i},
								{/if}<a href={l.href}>{l.text}</a>{/each}{/if}
					</dd>
				</div>
			{/each}
		</dl>
	</div>
{/if}

<style>
	p {
		margin: 0;
		line-height: 1.65;
		color: var(--text-md);
		white-space: pre-line;
	}
	dl {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 18px 32px;
	}
	dt {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	dd {
		margin: 2px 0 0;
		overflow-wrap: anywhere;
	}
	dd a:hover {
		color: var(--action);
	}
	@media (min-width: 1000px) {
		.long {
			display: grid;
			grid-template-columns: minmax(0, 3fr) minmax(0, 4fr);
			gap: 24px 64px;
			align-items: start;
		}
	}
	@media (max-width: 700px) {
		.about {
			display: grid;
			gap: 20px;
		}
		dl {
			display: grid;
			grid-template-columns: max-content minmax(0, 1fr);
			gap: 8px 20px;
		}
		dl > div {
			display: contents;
		}
		dt {
			font-size: inherit;
		}
		dd {
			margin: 0;
		}
	}
</style>
