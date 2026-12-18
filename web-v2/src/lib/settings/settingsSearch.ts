import { goto } from '$app/navigation';
import { searchSettings } from '#lib/api/search.js';
import { settingHref, settingPlace } from './search.js';

/** Props for @koblibs/ui's SettingsSearch, backed by the API's settings index. */
export const settingsSearch = {
	search: searchSettings,
	href: settingHref,
	place: settingPlace,
	go: (href: string) => void goto(href)
};
