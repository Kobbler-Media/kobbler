import { toasts } from '@koblibs/ui';

/** Runs a write, toasting what it did or why it failed; true when it worked. */
export async function act(
	work: () => Promise<unknown>,
	failed: string,
	done?: string
): Promise<boolean> {
	try {
		await work();
		if (done) toasts.show(done);
		return true;
	} catch (e) {
		toasts.error(failed, e);
		return false;
	}
}
