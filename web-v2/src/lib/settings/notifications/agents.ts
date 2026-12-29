import type { NotificationAgent, NotificationAgentType } from '#lib/api/notifications.js';

const TRIGGER_LABELS: Record<string, string> = {
	on_grab: 'Download started',
	on_import: 'Added to library or ready to stream',
	on_failed: 'Download failed',
	on_media_corrupt: 'Damaged file found',
	on_server_health: 'Server health alerts'
};

export function triggerLabel(trigger: string): string {
	return TRIGGER_LABELS[trigger] ?? trigger.replace(/^on_/, '').replace(/_/g, ' ');
}

/** on_test is how the Test button reaches an agent, never something to subscribe to. */
export function userTriggers(type: NotificationAgentType | undefined): string[] {
	return (type?.supported_triggers ?? []).filter((t) => t !== 'on_test');
}

/** Web Push agents are created by the server when a browser subscribes. */
export function addableTypes(types: NotificationAgentType[]): NotificationAgentType[] {
	return types.filter((t) => t.id !== 'webpush');
}

export interface AgentDraft {
	name: string;
	config: Record<string, string>;
	triggers: string[];
}

export const REDACTED = '••••••';

export function newDraft(type: NotificationAgentType): AgentDraft {
	return {
		name: '',
		config: Object.fromEntries(type.config_fields.map((f) => [f.key, f.default ?? ''])),
		triggers: userTriggers(type)
	};
}

/** Secrets come back redacted, so their inputs start empty and mean "keep". */
export function editDraft(
	type: NotificationAgentType | undefined,
	agent: NotificationAgent
): AgentDraft {
	const config: Record<string, string> = {};
	for (const f of type?.config_fields ?? []) {
		const v = agent.config[f.key];
		config[f.key] = f.field_type === 'secret' || v == null ? '' : String(v);
	}
	return { name: agent.name, config, triggers: agent.triggers.filter((t) => t !== 'on_test') };
}

export function hasStoredSecret(agent: NotificationAgent | undefined, key: string): boolean {
	return agent?.config[key] === REDACTED;
}

export type DraftResult =
	| { ok: true; config: Record<string, unknown>; name: string; triggers: string[] }
	| { ok: false; errors: Record<string, string> };

/** For a new agent: every filled field. For an edit: only changed fields, with a
 *  cleared field sent as null (the server drops the key) and an empty secret left alone. */
export function buildAgentInput(
	type: NotificationAgentType,
	draft: AgentDraft,
	existing?: NotificationAgent
): DraftResult {
	const errors: Record<string, string> = {};
	const config: Record<string, unknown> = {};
	const name = draft.name.trim();
	if (!name) errors.name = 'Give it a name.';
	for (const f of type.config_fields) {
		const text = (draft.config[f.key] ?? '').trim();
		const stored = existing?.config[f.key];
		const keepsSecret = f.field_type === 'secret' && hasStoredSecret(existing, f.key);
		if (!text) {
			if (f.required && !keepsSecret) errors[f.key] = 'Required.';
			else if (existing && stored != null && stored !== '' && f.field_type !== 'secret')
				config[f.key] = null;
			continue;
		}
		if (f.field_type === 'number' && !Number.isFinite(Number(text))) {
			errors[f.key] = 'Enter a number.';
			continue;
		}
		if (f.field_type === 'url' && !/^https?:\/\/\S+$/i.test(text)) {
			errors[f.key] = 'Enter a full address starting with http:// or https://.';
			continue;
		}
		if (existing && f.field_type !== 'secret' && String(stored ?? '') === text) continue;
		// Strings even for numbers: agents read config values with as_str(), as web v1 sent them.
		config[f.key] = text;
	}
	if (Object.keys(errors).length) return { ok: false, errors };
	return { ok: true, config, name, triggers: draft.triggers };
}

/** Field help comes from the server; keep its dashes out of the UI. */
export function plain(text: string | undefined): string {
	return (text ?? '').replace(/\s+[—–]\s+/g, ', ').trim();
}

export function triggerSummary(agent: NotificationAgent): string {
	const t = agent.triggers.filter((x) => x !== 'on_test');
	if (!t.length) return 'Sends nothing yet';
	return t.map(triggerLabel).join(', ');
}
