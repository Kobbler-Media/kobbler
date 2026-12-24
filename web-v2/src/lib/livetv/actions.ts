import { link, route } from '#lib/shell/link.js';
import type { Source } from './guide.js';

export interface LiveAction {
	label: string;
	href?: string;
	run?: () => void;
}

/** The occasional jobs behind the header's menu. */
export function liveActions(o: {
	source: Source;
	canManage: boolean;
	isAdmin: boolean;
	allLanguages: boolean;
	onfollows: () => void;
	onlanguages: () => void;
}): LiveAction[] {
	const iptv = o.source === 'iptv';
	return [
		{ label: 'What you follow', run: o.onfollows },
		...(iptv
			? [
					{
						label: o.allLanguages ? 'Only my languages' : 'Show every language',
						run: o.onlanguages
					}
				]
			: []),
		...(o.canManage
			? [
					iptv
						? { label: 'Review streams', href: link('/livetv/iptv/review') }
						: { label: 'Antenna channels', href: link('/livetv/channels') }
				]
			: []),
		...(o.isAdmin
			? [{ label: 'Live TV settings', href: route('/settings/[group]', { group: 'livetv' }) }]
			: [])
	];
}
