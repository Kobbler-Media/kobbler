import { sectionDef } from '#lib/settings/fields.js';

export async function load({ parent }) {
	await parent();
	return { barTitle: sectionDef('sections').title };
}
