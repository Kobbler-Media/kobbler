import { errorText } from '@koblibs/ui';

export type Settled<T> = { ok: true; value: T } | { ok: false; error: string };

export async function settle<T>(p: Promise<T>): Promise<Settled<T>> {
	try {
		return { ok: true, value: await p };
	} catch (e) {
		return { ok: false, error: errorText(e) };
	}
}
