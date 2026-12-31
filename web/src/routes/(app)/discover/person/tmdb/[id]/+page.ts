import { redirect } from '@sveltejs/kit';
import { getDiscoverPerson } from '#lib/api/discover.js';
import { must } from '#lib/api/load.js';
import { route } from '#lib/shell/link.js';

export async function load({ params }) {
	const person = await must(getDiscoverPerson(params.id));
	if (person.library_id) redirect(307, route('/people/[id]', { id: person.library_id }));
	return { person };
}
