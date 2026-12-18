import { describe, expect, it } from 'vitest';
import type { ChatMemoryUser, ChatProfileFact } from '#lib/api/types.js';
import { forgetResultLine, groupFacts, kindLabel, usageLine } from './memory.js';

const fact = (id: string, kind: ChatProfileFact['kind']): ChatProfileFact => ({
	id,
	kind,
	value: id,
	created_at: ''
});

describe('memory', () => {
	it('groups facts in prefers, likes, avoids order and drops empty groups', () => {
		const g = groupFacts([fact('a', 'avoids'), fact('l', 'likes'), fact('l2', 'likes')]);
		expect(g.map((x) => [x.label, x.facts.map((f) => f.id)])).toEqual([
			['Likes', ['l', 'l2']],
			['Avoids', ['a']]
		]);
	});

	it.each([
		['likes', 'Likes'],
		['weird', 'weird']
	])('kind %s', (k, l) => expect(kindLabel(k)).toBe(l));

	it.each([
		[{ messages: 1, sessions: 1, facts: 1 }, 'Forgot 1 message, 1 conversation and 1 fact.'],
		[{ messages: 12, sessions: 0, facts: 3 }, 'Forgot 12 messages, 0 conversations and 3 facts.']
	])('forget result %o', (r, line) => expect(forgetResultLine(r)).toBe(line));

	const u = (s: number, m: number, f: number) =>
		({ session_count: s, message_count: m, fact_count: f }) as ChatMemoryUser;
	it.each([
		[u(0, 0, 0), 'Has not used the assistant'],
		[u(1, 1, 0), '1 conversation, 1 message, 0 remembered'],
		[u(3, 40, 5), '3 conversations, 40 messages, 5 remembered']
	])('usage %o', (row, line) => expect(usageLine(row)).toBe(line));
});
