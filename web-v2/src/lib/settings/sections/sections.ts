import { getIptvRecordings } from '#lib/api/iptv.js';
import { getLivetvRecordings } from '#lib/api/livetv.js';
import { SECTION_IDS, type SectionId } from '#lib/shell/menu.js';

export const ABOUT: Record<SectionId, string> = {
	movies: 'Your films, and new ones to find.',
	tv: 'Shows, seasons and episodes, and what is new to watch.',
	sports: 'Leagues and recorded events.',
	livetv: 'Channels from a TV tuner, the guide and recordings.',
	iptv: 'Channels from IPTV sources, their guide and recordings.',
	audiobooks: 'Listening, with chapters and your place kept.',
	books: 'Reading here and on Kobo and Kindle.'
};

export function toggled(off: SectionId[], id: SectionId, on: boolean): SectionId[] {
	return SECTION_IDS.filter((s) => (s === id ? !on : off.includes(s)));
}

const SCHEDULED: Partial<Record<SectionId, () => Promise<number>>> = {
	livetv: async () => (await getLivetvRecordings({ status: 'scheduled', limit: 1 })).total,
	iptv: async () => (await getIptvRecordings('scheduled')).length
};

/** What to ask before turning a section off, or null when nothing would be missed. */
export async function warning(id: SectionId, name: string): Promise<string | null> {
	const count = await SCHEDULED[id]?.();
	if (!count) return null;
	const what = count === 1 ? '1 scheduled recording' : `${count} scheduled recordings`;
	return `${what} won't run while ${name} is off. Turn it off anyway?`;
}
