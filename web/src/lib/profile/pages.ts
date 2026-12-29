import { PROFILE } from '#lib/settings/groups.js';
import type { StaticRoute } from '#lib/shell/link.js';

/** Where each profile entry of the settings catalogue lives. */
const PAGES: Record<string, StaticRoute> = {
	you: '/profile',
	look: '/profile',
	menu: '/profile/menu',
	security: '/profile/security',
	alerts: '/profile/notifications',
	history: '/profile/history',
	readers: '/profile/readers',
	trackers: '/profile/trackers',
	voices: '/profile/voices',
	memory: '/profile/memory',
	link: '/profile/devices',
	signedin: '/profile/devices'
};

export const profileSection = (id: string) => PROFILE.sections.find((s) => s.id === id)!;

export const profilePage = (id: string): StaticRoute => PAGES[id] ?? '/profile';
