import { describe, expect, it } from 'vitest';
import type { NotificationAgent } from '#lib/api/notifications.js';
import { agentOfType, configText, googleWebhookUrl } from './setup.js';

const a = (agent_type: string, config: Record<string, unknown>) =>
	({ agent_type, config }) as NotificationAgent;

describe('chat setup', () => {
	it.each([
		['https://kob.example.com/', 'https://kob.example.com/api/v1/chat/google_chat/webhook'],
		['https://kob.example.com', 'https://kob.example.com/api/v1/chat/google_chat/webhook'],
		['', ''],
		[null, '']
	])('webhook for %s', (u, out) => expect(googleWebhookUrl(u)).toBe(out));

	it('finds the agent of a type and reads text config', () => {
		const agents = [a('pushover', {}), a('discord', { channel_id: ' 123 ', n: 4 })];
		const d = agentOfType(agents, 'discord');
		expect(configText(d, 'channel_id')).toBe('123');
		expect(configText(d, 'n')).toBe('');
		expect(configText(agentOfType(agents, 'google_chat'), 'space')).toBe('');
	});
});
