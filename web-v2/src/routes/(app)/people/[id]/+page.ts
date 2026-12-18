import { errorText } from '@koblibs/ui';
import { getPerson, getPersonFilmography } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [person, film] = await Promise.all([
		must(getPerson(params.id)),
		// Filmography comes from the metadata provider; the page still works without it.
		getPersonFilmography(params.id).then(
			(r) => ({ credits: r.credits, error: null }),
			(e: unknown) => ({ credits: [], error: errorText(e, 'Could not load the filmography') })
		)
	]);
	return { person, film };
}
