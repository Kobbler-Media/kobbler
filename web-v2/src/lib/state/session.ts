import type { MenuEntry } from '#lib/shell/menu.js';

export type SessionStatus = 'loading' | 'authed' | 'anon' | 'unreachable';

export interface Me {
	user_id: string;
	email: string;
	role: string;
	display_name: string | null;
	timezone: string | null;
	avatar_url: string | null;
	has_pin: boolean;
	is_kids: boolean;
	cast_receiver_app_id: string | null;
	menu: MenuEntry[];
}

/** Maps the /me probe to a session state. `null` is a network failure. A
 *  proxy in front of a stopped API answers 502/503/504, which must not read as
 *  "logged out". */
export function classifyMe(status: number | null): Exclude<SessionStatus, 'loading'> {
	if (status === null || status >= 500) return 'unreachable';
	if (status >= 200 && status < 300) return 'authed';
	return 'anon';
}
