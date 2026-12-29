import { describe, expect, it } from 'vitest';
import type { NotificationAgent, NotificationAgentType } from '#lib/api/notifications.js';
import {
	REDACTED,
	addableTypes,
	plain,
	buildAgentInput,
	editDraft,
	newDraft,
	triggerLabel,
	triggerSummary,
	userTriggers
} from './agents.js';

const pushover: NotificationAgentType = {
	id: 'pushover',
	display_name: 'Pushover',
	description: 'Send push notifications via Pushover',
	supported_triggers: ['on_grab', 'on_import', 'on_test'],
	config_fields: [
		{ key: 'user_key', label: 'User Key', field_type: 'secret', required: true },
		{ key: 'device', label: 'Device', field_type: 'string', required: false },
		{ key: 'priority', label: 'Priority', field_type: 'number', required: false, default: '0' },
		{ key: 'base_url', label: 'URL', field_type: 'url', required: false }
	]
};
const webpush: NotificationAgentType = { ...pushover, id: 'webpush', config_fields: [] };

const agent = (
	config: Record<string, unknown>,
	triggers = ['on_grab', 'on_test']
): NotificationAgent => ({
	id: 'a1',
	agent_type: 'pushover',
	name: 'Phone',
	enabled: true,
	config,
	triggers,
	created_at: '',
	updated_at: '',
	display_name: 'Pushover',
	description: ''
});

describe('triggers', () => {
	it.each([
		['on_grab', 'Download started'],
		['on_server_health', 'Server health alerts'],
		['on_new_thing', 'new thing']
	])('%s reads as %s', (t, label) => expect(triggerLabel(t)).toBe(label));

	it('leaves on_test out of what can be subscribed to', () => {
		expect(userTriggers(pushover)).toEqual(['on_grab', 'on_import']);
		expect(userTriggers(undefined)).toEqual([]);
	});

	it('summarises an agent without on_test', () => {
		expect(triggerSummary(agent({}))).toBe('Download started');
		expect(triggerSummary(agent({}, ['on_test']))).toBe('Sends nothing yet');
	});

	it('does not offer Web Push as a type to add', () => {
		expect(addableTypes([pushover, webpush]).map((t) => t.id)).toEqual(['pushover']);
	});
});

describe('plain', () => {
	it.each([
		['e.g. spaces/AAAA1234 — take it from the URL', 'e.g. spaces/AAAA1234, take it from the URL'],
		['no dash here', 'no dash here'],
		[undefined, '']
	])('%s', (input, out) => expect(plain(input)).toBe(out));
});

describe('drafts', () => {
	it('starts a new agent with defaults and every trigger on', () => {
		expect(newDraft(pushover)).toEqual({
			name: '',
			config: { user_key: '', device: '', priority: '0', base_url: '' },
			triggers: ['on_grab', 'on_import']
		});
	});

	it('starts an edit with secrets blank and values as text', () => {
		expect(
			editDraft(pushover, agent({ user_key: REDACTED, device: 'pixel', priority: 1 })).config
		).toEqual({
			user_key: '',
			device: 'pixel',
			priority: '1',
			base_url: ''
		});
	});
});

describe('buildAgentInput', () => {
	const draft = (config: Record<string, string>, name = 'Phone') => ({
		name,
		config,
		triggers: ['on_grab']
	});

	it.each([
		['missing name', draft({ user_key: 'k' }, ' '), { name: 'Give it a name.' }],
		['missing required secret', draft({ user_key: '' }), { user_key: 'Required.' }],
		['bad number', draft({ user_key: 'k', priority: 'high' }), { priority: 'Enter a number.' }],
		[
			'bad url',
			draft({ user_key: 'k', base_url: 'plex.local' }),
			{ base_url: 'Enter a full address starting with http:// or https://.' }
		]
	])('rejects %s', (_, d, errors) => {
		expect(buildAgentInput(pushover, d)).toEqual({ ok: false, errors });
	});

	it('sends every filled field for a new agent, as text', () => {
		expect(
			buildAgentInput(pushover, draft({ user_key: ' k ', device: '', priority: '2', base_url: '' }))
		).toEqual({
			ok: true,
			name: 'Phone',
			config: { user_key: 'k', priority: '2' },
			triggers: ['on_grab']
		});
	});

	it('on edit keeps a stored secret, clears an emptied field and skips unchanged ones', () => {
		const existing = agent({ user_key: REDACTED, device: 'pixel', priority: '0' });
		expect(
			buildAgentInput(
				pushover,
				draft({ user_key: '', device: '', priority: '0', base_url: '' }),
				existing
			)
		).toEqual({
			ok: true,
			name: 'Phone',
			config: { device: null },
			triggers: ['on_grab']
		});
	});

	it('on edit sends a replaced secret', () => {
		const existing = agent({ user_key: REDACTED });
		const r = buildAgentInput(pushover, draft({ user_key: 'new' }), existing);
		expect(r.ok && r.config).toEqual({ user_key: 'new' });
	});
});
