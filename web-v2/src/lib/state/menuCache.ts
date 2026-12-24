import type { MenuEntry } from '#lib/shell/menu.js';

const KEY = 'kobbler_menu';

export function loadMenu(): MenuEntry[] | null {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		return Array.isArray(saved) ? (saved as MenuEntry[]) : null;
	} catch {
		return null;
	}
}

/** Only saves the next visit a flash of what this person has hidden, so failing is fine. */
export function saveMenu(menu: MenuEntry[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(menu));
	} catch {
		return;
	}
}
