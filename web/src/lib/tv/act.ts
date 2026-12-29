import { invalidateAll } from '$app/navigation';
import { toasts } from '@koblibs/ui';

/** Run a write, toast its real outcome, then reload the page data. */
export async function act<T>(
	fn: () => Promise<T>,
	done: string | ((r: T) => string),
	failed: string
): Promise<boolean> {
	let r: T;
	try {
		r = await fn();
	} catch (e) {
		toasts.error(failed, e);
		return false;
	}
	toasts.show(typeof done === 'function' ? done(r) : done);
	await invalidateAll();
	return true;
}
