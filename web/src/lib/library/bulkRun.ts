import { errorText, toasts } from '@koblibs/ui';

export interface RunResult {
	done: number;
	failed: { id: string; reason: string }[];
}

/** Runs one request per title, a few at a time, carrying on past the ones that fail. */
export async function runEach<T extends { id: string }>(
	items: T[],
	run: (item: T) => Promise<unknown>,
	atOnce = 4
): Promise<RunResult> {
	const out: RunResult = { done: 0, failed: [] };
	const queue = items.values();
	const worker = async () => {
		for (const item of queue)
			try {
				await run(item);
				out.done++;
			} catch (e) {
				out.failed.push({ id: item.id, reason: errorText(e, 'It did not work') });
			}
	};
	await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
	return out;
}

/** runEach() with the outcome as a toast: `done(3)` might say "Marked 3 movies watched". */
export async function actOnEach<T extends { id: string }>(
	items: T[],
	run: (item: T) => Promise<unknown>,
	done: (n: number) => string
): Promise<void> {
	const r = await runEach(items, run);
	if (!r.failed.length) toasts.show(done(r.done));
	else
		toasts.error(
			`${r.done ? `${done(r.done)}. ` : ''}${r.failed.length} failed`,
			new Error(r.failed[0].reason)
		);
}
