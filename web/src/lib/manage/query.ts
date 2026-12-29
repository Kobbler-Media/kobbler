import { goto } from '$app/navigation';
import { page } from '$app/state';

/** Writes one query parameter in place: no history entry, scroll and focus
 *  left alone. Loads that don't read the URL don't rerun. */
export function setQuery(values: Record<string, string | null | undefined>): Promise<void> {
	const url = new URL(page.url.href);
	for (const [k, v] of Object.entries(values)) {
		if (v) url.searchParams.set(k, v);
		else url.searchParams.delete(k);
	}
	return goto(url, { replace: true, reset: false });
}
