import { describe, expect, it } from 'vitest';
import { findTarget, GROUPS } from './groups.js';

// Page labels the search index sends as ?find=<label> for v1 settings pages.
// The per-person pages (voice presets, chat memory, histories) open the profile,
// and Playback Reports opens Manage, Health (palette/pages.ts).
const INDEX_PAGES = [
	'Devices',
	'Media Roots',
	'Users',
	'Chat Identities',
	'Sessions',
	'API Tokens',
	'General Settings',
	'Audio & Speech Settings',
	'Obtain Settings',
	'Streaming Settings',
	'Cast Settings',
	'Metadata Settings',
	'Subtitle Settings',
	'Search & AI Settings',
	'Integrations',
	'Notification Settings',
	'Job Concurrency',
	'Backup',
	'Discover Settings',
	'Migration',
	'Kobo Proxy Settings',
	'Processing Settings'
];

describe('every search-index settings page resolves', () => {
	it.each(INDEX_PAGES)('%s', (label) => {
		expect(findTarget(label)).toBeDefined();
	});
});

// The API builds settings-search links as <group path>?find=<field key or section id>.
const ANCHORS = GROUPS.flatMap((g) =>
	g.sections.flatMap((s) => [
		[g.id, s.id] as const,
		...(s.fields ?? []).map((f) => [g.id, f.key] as const)
	])
);

describe('every settings-search link opens its own group', () => {
	it.each(ANCHORS)('%s: %s', (group, find) => {
		expect(findTarget(find)?.group.id).toBe(group);
	});
});
