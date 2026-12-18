import type { PlexHomeUser, PlexLink, PlexStatus } from '#lib/api/plex.js';
import type { UserSummary } from '#lib/api/types.js';

export const personName = (u: UserSummary) => u.display_name || u.email;

/** The linked account, else a Plex user with the same name as the profile. */
export function suggestChoice(u: UserSummary, status: PlexStatus): string {
	const linked = status.links.find((l) => l.user_id === u.id);
	if (linked) return String(linked.plex_user_id);
	const name = personName(u).toLowerCase();
	const match = status.plex_users.find((p) => p.title.toLowerCase() === name);
	return match ? String(match.id) : '';
}

export function timeAgo(iso: string, now: Date): string {
	const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
	if (s < 60) return 'just now';
	const [n, unit] =
		s < 3600
			? [Math.floor(s / 60), 'minute']
			: s < 86400
				? [Math.floor(s / 3600), 'hour']
				: [Math.floor(s / 86400), 'day'];
	return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

export function linkLine(link: PlexLink | undefined, now: Date): { text: string; error: boolean } {
	if (!link) return { text: 'Not linked', error: false };
	if (link.last_error) return { text: link.last_error, error: true };
	const who = `Linked to ${link.plex_title}`;
	return {
		text: link.last_synced_at
			? `${who}, synced ${timeAgo(link.last_synced_at, now)}`
			: `${who}, waiting for the first sync`,
		error: false
	};
}

export type RowAction = 'link' | 'unlink' | 'none';

export function rowAction(choice: string, link: PlexLink | undefined): RowAction {
	if (choice && String(link?.plex_user_id ?? '') !== choice) return 'link';
	if (link && !choice) return 'unlink';
	return 'none';
}

/** Protected Home users need their PIN to switch to; the owner never does. */
export function needsPin(picked: PlexHomeUser | undefined, link: PlexLink | undefined): boolean {
	return !!picked && picked.protected && !picked.admin && link?.plex_user_id !== picked.id;
}

export function plexUserLabel(p: PlexHomeUser): string {
	return p.admin ? `${p.title} (owner)` : p.title;
}
