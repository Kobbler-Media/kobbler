import type { ChatFactKind, ChatMemoryUser, ChatProfileFact } from '#lib/api/types.js';

export const KINDS: { value: ChatFactKind; label: string; help: string }[] = [
	{ value: 'prefers', label: 'Prefers', help: 'How you like things done' },
	{ value: 'likes', label: 'Likes', help: 'What you enjoy' },
	{ value: 'avoids', label: 'Avoids', help: 'What you would rather not' }
];

export function kindLabel(kind: string): string {
	return KINDS.find((k) => k.value === kind)?.label ?? kind;
}

export function groupFacts(
	facts: ChatProfileFact[]
): { kind: ChatFactKind; label: string; facts: ChatProfileFact[] }[] {
	return KINDS.map((k) => ({
		kind: k.value,
		label: k.label,
		facts: facts.filter((f) => f.kind === k.value)
	})).filter((g) => g.facts.length);
}

export function forgetResultLine(r: { messages: number; sessions: number; facts: number }): string {
	const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
	return `Forgot ${n(r.messages, 'message', 'messages')}, ${n(r.sessions, 'conversation', 'conversations')} and ${n(r.facts, 'fact', 'facts')}.`;
}

export function usageLine(u: ChatMemoryUser): string {
	if (!u.session_count && !u.message_count && !u.fact_count) return 'Has not used the assistant';
	const parts = [
		`${u.session_count} ${u.session_count === 1 ? 'conversation' : 'conversations'}`,
		`${u.message_count} ${u.message_count === 1 ? 'message' : 'messages'}`,
		`${u.fact_count} remembered`
	];
	return parts.join(', ');
}
