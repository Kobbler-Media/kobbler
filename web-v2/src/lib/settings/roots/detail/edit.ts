import type { MediaRoot } from '#lib/api/types.js';

export interface RootForm {
	name: string;
	path: string;
	auto_add: boolean;
	/** Text so an empty box means "use the global default". */
	max_concurrent_io: string;
	scan_interval_seconds: string;
}

export type RootUpdate = {
	name?: string;
	path?: string;
	auto_add?: boolean;
	max_concurrent_io?: number;
	scan_interval_seconds?: number;
};

export function formFromRoot(r: MediaRoot): RootForm {
	return {
		name: r.name,
		path: r.path,
		auto_add: r.auto_add,
		max_concurrent_io: String(r.max_concurrent_io ?? 1),
		scan_interval_seconds: r.scan_interval_seconds == null ? '' : String(r.scan_interval_seconds)
	};
}

export type FormErrors = Partial<Record<keyof RootForm, string>>;

export const IO_RANGE = [1, 16] as const;
export const SCAN_RANGE = [60, 86400] as const;

function whole(s: string): number | null {
	const t = s.trim();
	return /^\d+$/.test(t) ? Number(t) : null;
}

export function validate(f: RootForm): FormErrors {
	const e: FormErrors = {};
	if (!f.path.trim()) e.path = 'Choose a folder.';
	const io = whole(f.max_concurrent_io);
	if (io === null || io < IO_RANGE[0] || io > IO_RANGE[1])
		e.max_concurrent_io = `Use a whole number from ${IO_RANGE[0]} to ${IO_RANGE[1]}.`;
	if (f.scan_interval_seconds.trim() !== '') {
		const s = whole(f.scan_interval_seconds);
		if (s === null || s < SCAN_RANGE[0] || s > SCAN_RANGE[1])
			e.scan_interval_seconds = `Use ${SCAN_RANGE[0]} to ${SCAN_RANGE[1]} seconds, or leave it empty.`;
	}
	return e;
}

/** Only the fields that changed. The server reads scan_interval_seconds = 0 as
 *  "clear the override", and an omitted field as "leave it alone". */
export function diff(r: MediaRoot, f: RootForm): RootUpdate {
	const out: RootUpdate = {};
	const name = f.name.trim();
	if (name !== r.name) out.name = name;
	const path = f.path.trim();
	if (path !== r.path) out.path = path;
	if (f.auto_add !== r.auto_add) out.auto_add = f.auto_add;
	const io = whole(f.max_concurrent_io);
	if (io !== null && io !== r.max_concurrent_io) out.max_concurrent_io = io;
	const scan = f.scan_interval_seconds.trim() === '' ? null : whole(f.scan_interval_seconds);
	if (scan !== (r.scan_interval_seconds ?? null)) out.scan_interval_seconds = scan ?? 0;
	return out;
}

export function isDirty(r: MediaRoot, f: RootForm): boolean {
	return Object.keys(diff(r, f)).length > 0;
}
