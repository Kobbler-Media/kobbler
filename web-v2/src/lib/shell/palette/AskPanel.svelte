<script lang="ts">
	import { marked } from 'marked';
	import DOMPurify from 'dompurify';
	import { asset } from '$app/paths';
	import { chat } from '#lib/state/chat.svelte.js';
	import { appLink } from '#lib/media/links.js';
	import { route } from '#lib/shell/link.js';
	import { QUESTIONS } from './start.js';

	let { onask, onnavigate }: { onask: (q: string) => void; onnavigate: (href: string) => void } =
		$props();
	const html = (md: string) => DOMPurify.sanitize(marked.parse(md, { async: false }) as string);
	let log = $state<HTMLDivElement>();

	$effect(() => {
		void chat.messages.at(-1)?.content;
		log?.scrollTo({ top: log.scrollHeight });
	});
</script>

<div class="ask" bind:this={log} aria-live="polite">
	{#if chat.available === false}
		<p class="hint">
			Ask needs a chat model, and this server has none yet.
			<a
				href={route('/settings/[group]/[topic]', { group: 'search', topic: 'assistant' })}
				onclick={(e) => {
					e.preventDefault();
					onnavigate(route('/settings/[group]/[topic]', { group: 'search', topic: 'assistant' }));
				}}
			>
				Set one up in Settings
			</a>
		</p>
	{:else if chat.messages.length === 0}
		<p class="hint">Ask about your library and what you've watched.</p>
		<div class="questions">
			{#each QUESTIONS as q (q)}
				<button onclick={() => onask(q)}>{q}</button>
			{/each}
		</div>
	{/if}
	{#each chat.messages as m, i (i)}
		{#if m.role === 'user'}
			<div class="user">{m.content}</div>
		{:else}
			<div class="assistant">
				<img src={asset('brand.png')} alt="" width="28" height="28" />
				<div class="body">
					{#if m.content}
						<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized with DOMPurify -->
						<div class="md">{@html html(m.content)}</div>
					{:else}
						<span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span>
					{/if}
					{#if m.sources?.length}
						<div class="chips">
							{#each m.sources as s (s.type + s.id)}
								<a
									class="chip"
									href={appLink(s.url)}
									onclick={(e) => {
										e.preventDefault();
										onnavigate(appLink(s.url));
									}}
								>
									{#if s.coverUrl}<img src={s.coverUrl} alt="" />{/if}
									<span>
										<strong>{s.title}</strong>{#if s.year}<small>{s.year}</small>{/if}
									</span>
								</a>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		{/if}
	{/each}
	{#if chat.error}<p class="err" role="alert">{chat.error}</p>{/if}
	{#if chat.messages.length && !chat.streaming}
		<button class="again" onclick={() => chat.clear()}>Start a new chat</button>
	{/if}
</div>

<style>
	.ask {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 16px 20px;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.hint {
		color: var(--text-lo);
		padding: 4px 0;
	}
	.hint a,
	.again {
		color: var(--action);
		font-weight: 600;
	}
	.again {
		align-self: center;
		min-height: var(--hit);
	}
	.questions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
	}
	.questions button {
		min-height: var(--hit);
		padding: 8px 16px;
		border-radius: var(--pill);
		background: var(--elev2);
		text-align: left;
		font-weight: 550;
	}
	.questions button:hover {
		background: var(--elev3);
	}
	.user {
		align-self: flex-end;
		max-width: 85%;
		padding: 10px 16px;
		border-radius: 18px;
		background: var(--elev2);
	}
	.assistant {
		display: flex;
		gap: 12px;
	}
	.assistant > img {
		border-radius: 50%;
		flex: none;
	}
	.body {
		flex: 1;
		min-width: 0;
		line-height: 1.6;
	}
	.md :global(p + p),
	.md :global(ol),
	.md :global(ul) {
		margin-top: 8px;
	}
	.md :global(ol),
	.md :global(ul) {
		padding-left: 22px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 12px;
	}
	.chip {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 12px 6px 6px;
		border-radius: var(--r2);
		background: var(--elev2);
		font-size: var(--fs-sm);
	}
	.chip:hover {
		background: var(--elev3);
	}
	.chip img {
		width: 28px;
		height: 42px;
		object-fit: cover;
		border-radius: 4px;
	}
	.chip span {
		display: flex;
		flex-direction: column;
	}
	small {
		color: var(--text-lo);
	}
	.typing {
		display: inline-flex;
		gap: 4px;
		padding: 8px 0;
	}
	.typing i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-lo);
		animation: b 1s infinite;
	}
	.typing i:nth-child(2) {
		animation-delay: 0.15s;
	}
	.typing i:nth-child(3) {
		animation-delay: 0.3s;
	}
	@keyframes b {
		50% {
			opacity: 0.3;
			transform: translateY(-3px);
		}
	}
	.err {
		color: var(--err);
	}
</style>
