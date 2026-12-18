export interface ChatSource {
	type: string;
	id: string;
	title: string;
	url: string;
	coverUrl?: string;
	year?: number;
}

export type ChatEvent =
	{ kind: 'delta'; text: string } | { kind: 'sources'; sources: ChatSource[] };

/** Incremental parser for /chat/completions: OpenAI-style deltas plus a
 *  kobbler `event: sources` frame. Feed chunks; complete lines are parsed. */
export function createChatParser() {
	let buffer = '';
	let eventType: string | null = null;
	return function feed(chunk: string): ChatEvent[] {
		buffer += chunk;
		const lines = buffer.split('\n');
		buffer = lines.pop() ?? '';
		const out: ChatEvent[] = [];
		for (const raw of lines) {
			const line = raw.replace(/\r$/, '');
			if (line.startsWith('event: ')) {
				eventType = line.slice(7).trim();
				continue;
			}
			if (!line.startsWith('data: ')) continue;
			const data = line.slice(6).trim();
			const type = eventType;
			eventType = null;
			if (data === '[DONE]') continue;
			try {
				const parsed = JSON.parse(data);
				if (type === 'sources' && Array.isArray(parsed)) {
					out.push({
						kind: 'sources',
						sources: parsed.map((s: Record<string, unknown>) => ({
							type: String(s.type),
							id: String(s.id),
							title: String(s.title),
							url: String(s.url),
							coverUrl: (s.cover_url as string | undefined) ?? undefined,
							year: (s.year as number | undefined) ?? undefined
						}))
					});
				} else {
					const text = parsed.choices?.[0]?.delta?.content;
					if (text) out.push({ kind: 'delta', text });
				}
			} catch {
				// keep-alive comments and partial frames
			}
		}
		return out;
	};
}
