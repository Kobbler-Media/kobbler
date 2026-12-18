import type { IngestTokenSummary, SessionSummary, UserSummary } from '#lib/api/types.js';
import { joinMeta } from '#lib/media/format.js';
import { ago } from '#lib/manage/time.js';

export type Role = 'admin' | 'contributor' | 'viewer';

export const ROLES: { value: Role; label: string; help: string }[] = [
	{ value: 'viewer', label: 'Viewer', help: 'Watches, reads and listens.' },
	{ value: 'contributor', label: 'Contributor', help: 'Can also add and manage media.' },
	{ value: 'admin', label: 'Admin', help: 'Can also change settings and manage people.' }
];

export function roleLabel(role: string): string {
	return ROLES.find((r) => r.value === role)?.label ?? role;
}

export function userName(u: Pick<UserSummary, 'display_name' | 'email'>): string {
	return u.display_name?.trim() || u.email;
}

export function userMeta(u: UserSummary, meId: string | undefined): string {
	return joinMeta(
		u.display_name?.trim() && u.email,
		roleLabel(u.role),
		u.is_kids && 'Kids profile',
		u.id === meId && 'You'
	);
}

export function sortUsers(users: UserSummary[], meId: string | undefined): UserSummary[] {
	return [...users].sort(
		(a, b) =>
			Number(b.id === meId) - Number(a.id === meId) || userName(a).localeCompare(userName(b))
	);
}

export interface UserDraft {
	email: string;
	display_name: string;
	password: string;
	role: Role;
	is_kids: boolean;
	timezone: string;
}

export function emptyDraft(): UserDraft {
	return {
		email: '',
		display_name: '',
		password: '',
		role: 'viewer',
		is_kids: false,
		timezone: ''
	};
}

export function draftFromUser(u: UserSummary): UserDraft {
	return {
		email: u.email,
		display_name: u.display_name ?? '',
		password: '',
		role: (ROLES.some((r) => r.value === u.role) ? u.role : 'viewer') as Role,
		is_kids: u.is_kids,
		timezone: u.timezone ?? ''
	};
}

export type UserField = 'email' | 'display_name' | 'password' | 'role' | 'timezone' | 'form';
export type FieldErrors = Partial<Record<UserField, string>>;

/** Same limit the API checks (admin/users.rs). */
export const MIN_PASSWORD = 8;

export function passwordError(pw: string): string {
	return pw.trim().length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : '';
}

export function validateDraft(d: UserDraft, mode: 'add' | 'edit'): FieldErrors {
	const e: FieldErrors = {};
	const email = d.email.trim();
	if (!email) e.email = 'Enter an email address.';
	else if (!/^[^\s@]+@[^\s@]+$/.test(email)) e.email = 'That does not look like an email address.';
	if (mode === 'add' && passwordError(d.password)) e.password = passwordError(d.password);
	return e;
}

export interface UserPatch {
	email?: string;
	display_name?: string;
	role?: string;
	is_kids?: boolean;
	timezone?: string;
}

/** Changed fields only: the API applies each field in turn and stops at the
 *  first failure, so unchanged ones should not be resent. */
export function userPatch(u: UserSummary, d: UserDraft): UserPatch {
	const p: UserPatch = {};
	const before = draftFromUser(u);
	if (d.email.trim() !== before.email) p.email = d.email.trim();
	if (d.display_name.trim() !== before.display_name.trim()) p.display_name = d.display_name.trim();
	if (d.role !== before.role) p.role = d.role;
	if (d.is_kids !== before.is_kids) p.is_kids = d.is_kids;
	if (d.timezone !== before.timezone) p.timezone = d.timezone;
	return p;
}

/** Which field an API refusal belongs to (messages from admin/users.rs). */
export function errorField(message: string): { field: UserField; message: string } {
	const m = message.toLowerCase();
	if (m.includes('password')) return { field: 'password', message: sentence(message) };
	if (m.includes('email')) return { field: 'email', message: sentence(message) };
	// create_user answers every insert failure, a taken email included, this way.
	if (m === 'failed to create user')
		return {
			field: 'email',
			message: 'Could not add this person. Check that the email is not already in use.'
		};
	if (m.includes('admin') || m.includes('role'))
		return { field: 'role', message: sentence(message) };
	if (m.includes('zone')) return { field: 'timezone', message: sentence(message) };
	return { field: 'form', message: sentence(message) };
}

function sentence(s: string): string {
	const t = s.trim();
	return t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
}

// Sessions

const CLIENT_LABELS: Record<string, string> = {
	android: 'Android',
	androidtv: 'Android TV',
	desktop: 'Desktop app',
	web: 'Browser',
	ios: 'iPhone or iPad'
};

export function clientLabel(kind: string | null): string {
	return kind ? (CLIENT_LABELS[kind] ?? kind) : 'Unknown app';
}

export function sessionTitle(s: SessionSummary): string {
	if (s.is_current) return 'This browser';
	return s.device_name?.trim() || clientLabel(s.client_kind);
}

export function expiryLabel(iso: string, now = Date.now()): string {
	const days = Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
	if (days <= 0) return 'Expired';
	if (days === 1) return 'Expires tomorrow';
	if (days <= 7) return `Expires in ${days} days`;
	return `Expires ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function sessionMeta(s: SessionSummary, now = Date.now()): string {
	return joinMeta(
		s.device_name?.trim() && clientLabel(s.client_kind),
		s.last_used_at ? `Used ${ago(s.last_used_at, now)}` : `Signed in ${ago(s.created_at, now)}`,
		expiryLabel(s.expires_at, now),
		s.created_by_email && `Set up by ${s.created_by_email}`
	);
}

export interface SessionGroup {
	userId: string;
	name: string;
	sessions: SessionSummary[];
}

const lastSeen = (s: SessionSummary) => new Date(s.last_used_at ?? s.created_at).getTime();

/** One group per person, yours first; inside a group the current session
 *  first, then most recently used. */
export function groupSessions(
	sessions: SessionSummary[],
	meId: string | undefined
): SessionGroup[] {
	const by = new Map<string, SessionGroup>();
	for (const s of sessions) {
		const g = by.get(s.user_id) ?? {
			userId: s.user_id,
			name: s.display_name?.trim() || s.email,
			sessions: []
		};
		g.sessions.push(s);
		by.set(s.user_id, g);
	}
	for (const g of by.values())
		g.sessions.sort(
			(a, b) => Number(b.is_current) - Number(a.is_current) || lastSeen(b) - lastSeen(a)
		);
	return [...by.values()].sort(
		(a, b) => Number(b.userId === meId) - Number(a.userId === meId) || a.name.localeCompare(b.name)
	);
}

// Upload tokens

export function tokenTitle(t: Pick<IngestTokenSummary, 'name'>): string {
	return t.name?.trim() || 'Unnamed token';
}

export function tokenMeta(t: IngestTokenSummary): string {
	const made = new Date(t.created_at).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
	return joinMeta(`Made ${made}`, t.revoked && 'Revoked');
}

export function sortTokens(tokens: IngestTokenSummary[]): IngestTokenSummary[] {
	return [...tokens].sort(
		(a, b) => Number(a.revoked) - Number(b.revoked) || b.created_at.localeCompare(a.created_at)
	);
}

/** Where Kobload and scripts post finished downloads (POST /api/v1/ingest/{token}). */
export function uploadAddress(origin: string, token: string): string {
	return `${origin.replace(/\/$/, '')}/api/v1/ingest/${token}`;
}
