/** What a page adds once it has loaded. A reload of the same page keeps showing what it had, so
 *  rails don't blink out after every change. */
export function kept<T>(key: () => string, load: () => Promise<T | null>) {
	let got = $state.raw<{ key: string; value: T | null } | null>(null);
	$effect(() => {
		const k = key();
		let on = true;
		void load().then((value) => on && (got = { key: k, value }));
		return () => (on = false);
	});
	return {
		get current(): T | null {
			return got?.key === key() ? got.value : null;
		}
	};
}
