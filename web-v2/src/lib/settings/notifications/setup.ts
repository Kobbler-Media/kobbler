import type { NotificationAgent } from '#lib/api/notifications.js';

export const GOOGLE_WEBHOOK_PATH = '/api/v1/chat/google_chat/webhook';

export function agentOfType(
	agents: NotificationAgent[],
	type: string
): NotificationAgent | undefined {
	return agents.find((a) => a.agent_type === type);
}

export function configText(agent: NotificationAgent | undefined, key: string): string {
	const v = agent?.config[key];
	return typeof v === 'string' ? v.trim() : '';
}

export function googleWebhookUrl(publicUrl: string | null | undefined): string {
	const base = (publicUrl ?? '').trim().replace(/\/+$/, '');
	return base ? base + GOOGLE_WEBHOOK_PATH : '';
}
