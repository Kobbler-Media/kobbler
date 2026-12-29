import type { ChatIdentity, ChatPendingPairing, UserSummary } from '#lib/api/types.js';
import type { Tone } from '@koblibs/ui';

export const CEILINGS = [
	{ value: 'viewer', label: 'Viewer', help: 'Can ask anything, changes nothing' },
	{ value: 'contributor', label: 'Contributor', help: 'Can request downloads and edit lists' },
	{ value: 'admin', label: 'Admin', help: 'No limit beyond their own role' }
] as const;

export function ceilingLabel(role: string): string {
	return CEILINGS.find((c) => c.value === role)?.label ?? role;
}

export function identityLabel(i: ChatIdentity): string {
	return i.address || i.external_id || 'Unnamed address';
}

export function identityStatus(i: ChatIdentity): { label: string; tone: Tone } {
	if (i.status === 'disabled') return { label: 'Off', tone: 'quiet' };
	if (i.status === 'awaiting_first_message') return { label: 'Not used yet', tone: 'want' };
	return { label: 'Active', tone: 'ok' };
}

export function personLabel(u: { display_name?: string | null; email: string }): string {
	return u.display_name?.trim() || u.email;
}

export function userOptions(users: UserSummary[]): { value: string; label: string }[] {
	return users
		.map((u) => ({ value: u.id, label: personLabel(u) }))
		.sort((a, b) => a.label.localeCompare(b.label));
}

/** Discord has no stable readable address, so its binding is the numeric user id. */
export function addressHint(transport: string): {
	label: string;
	placeholder: string;
	help: string;
} {
	if (transport === 'discord') {
		return {
			label: 'Discord user ID',
			placeholder: '461291837402193920',
			help: 'With Developer Mode on in Discord, right-click their name and pick Copy User ID. Or have them message the bot and approve the code it gives them.'
		};
	}
	return {
		label: 'Chat address',
		placeholder: 'her@example.com',
		help: 'The email address they use in Google Chat.'
	};
}

export function transportName(
	id: string,
	transports: { id: string; display_name: string }[]
): string {
	return transports.find((t) => t.id === id)?.display_name ?? id;
}

/** "12 min left", or null once the code has expired. */
export function pairingTimeLeft(p: ChatPendingPairing, now = Date.now()): string | null {
	const ms = new Date(p.expires_at).getTime() - now;
	if (!(ms > 0)) return null;
	return `${Math.max(1, Math.round(ms / 60000))} min left`;
}

export interface IdentityDraft {
	transport: string;
	userId: string;
	address: string;
	maxRole: string;
	enabled: boolean;
}

export function identityErrors(d: IdentityDraft, editing: boolean): Record<string, string> {
	const errors: Record<string, string> = {};
	if (!d.transport) errors.transport = 'Pick a chat service.';
	if (!d.userId) errors.userId = 'Pick the person this belongs to.';
	if (!editing && !d.address.trim()) errors.address = 'Enter their address.';
	if (d.transport === 'discord' && d.address.trim() && !/^\d{15,22}$/.test(d.address.trim())) {
		errors.address = 'A Discord user ID is a long number.';
	}
	return errors;
}
