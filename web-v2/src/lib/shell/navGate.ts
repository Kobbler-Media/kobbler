// Mirrors KIDS_BLOCKED_PREFIXES in crates/routes/src/kids_guard.rs: these sections only answer 403 on a kids profile.
const KIDS_BLOCKED = ['/sports', '/livetv'];

export function kidsBlocked(href: string): boolean {
	return KIDS_BLOCKED.some((p) => href === p || href.startsWith(p + '/'));
}

export function forProfile<T extends { href: string }>(items: T[], isKids: boolean): T[] {
	return isKids ? items.filter((i) => !kidsBlocked(i.href)) : items;
}
