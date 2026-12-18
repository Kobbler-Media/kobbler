import { errorText } from '@koblibs/ui';
import { getChatStatus } from '#lib/api/chat.js';
import { createChatParser, type ChatSource } from './chatStream.js';

export interface ChatMessage {
	role: 'user' | 'assistant';
	content: string;
	sources?: ChatSource[];
}

class Chat {
	messages = $state<ChatMessage[]>([]);
	streaming = $state(false);
	/** null until checked; the palette asks once per session. */
	available = $state<boolean | null>(null);
	error = $state<string | null>(null);
	#abort: AbortController | null = null;

	async send(text: string) {
		const content = text.trim();
		if (!content || this.streaming) return;
		this.#abort?.abort();
		this.#abort = new AbortController();
		this.messages = [...this.messages, { role: 'user', content }];
		const history = this.messages.map(({ role, content }) => ({ role, content }));
		this.messages = [...this.messages, { role: 'assistant', content: '' }];
		this.streaming = true;
		this.error = null;
		const last = () => this.messages[this.messages.length - 1];
		try {
			const res = await fetch('/api/v1/admin/chat/completions', {
				method: 'POST',
				credentials: 'include',
				headers: { 'Content-Type': 'application/json' },
				signal: this.#abort.signal,
				body: JSON.stringify({ messages: history, stream: true })
			});
			if (!res.ok || !res.body) throw new Error((await res.text()) || `Ask failed (${res.status})`);
			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			const feed = createChatParser();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				for (const ev of feed(decoder.decode(value, { stream: true }))) {
					if (ev.kind === 'delta') last().content += ev.text;
					else last().sources = ev.sources;
				}
			}
		} catch (e) {
			if (e instanceof DOMException && e.name === 'AbortError') return;
			this.error = errorText(e, 'Ask failed');
			if (!last().content) this.messages = this.messages.slice(0, -1);
		} finally {
			this.streaming = false;
		}
	}

	async checkAvailable() {
		if (this.available !== null) return;
		try {
			const s = await getChatStatus();
			this.available = s.enabled && s.configured;
		} catch {
			this.available = false;
		}
	}

	clear() {
		this.#abort?.abort();
		this.messages = [];
		this.error = null;
		this.streaming = false;
	}
}

export const chat = new Chat();
