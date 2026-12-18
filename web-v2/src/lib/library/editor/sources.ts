import { list } from '#lib/media/fields.js';

/** text and long are single values, list is comma separated in the form, art is an image URL. */
export type FieldKind = 'text' | 'long' | 'list' | 'art';

export interface FieldSpec {
	key: string;
	label: string;
	kind: FieldKind;
	/** Lists where taking every source's entries together makes sense: genres, alternate titles. */
	combine?: boolean;
	/** A list the form holds as an array, for entries that may contain commas (titles). */
	array?: boolean;
}

export interface Source {
	id: string;
	label: string;
	values: Record<string, unknown>;
}

export interface Option {
	id: string;
	label: string;
	value: unknown;
}

export type Values = Record<string, unknown>;

export const CURRENT = 'current';
export const COMBINE = 'combine';
/** The value in the form matches no option: someone typed it. */
export const EDITED = 'edited';

const asList = (v: unknown): string[] =>
	Array.isArray(v)
		? v
				.map(String)
				.map((s) => s.trim())
				.filter(Boolean)
		: list(typeof v === 'string' ? v : '');
const asText = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
const listKey = (v: unknown) =>
	asList(v)
		.map((s) => s.toLowerCase())
		.sort()
		.join('\n');

export function isEmpty(kind: FieldKind, v: unknown): boolean {
	return kind === 'list' ? asList(v).length === 0 : asText(v) === '';
}

export function same(kind: FieldKind, a: unknown, b: unknown): boolean {
	return kind === 'list' ? listKey(a) === listKey(b) : asText(a) === asText(b);
}

/** Every entry of every list once, spelled as it was first met. */
export function combined(lists: unknown[]): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const item of lists.flatMap(asList)) {
		const k = item.toLowerCase();
		if (!seen.has(k)) {
			seen.add(k);
			out.push(item);
		}
	}
	return out;
}

export function optionsFor(spec: FieldSpec, current: Values, sources: Source[]): Option[] {
	const opts: Option[] = [{ id: CURRENT, label: 'Yours', value: current[spec.key] }];
	for (const s of sources)
		if (!isEmpty(spec.kind, s.values[spec.key]))
			opts.push({ id: s.id, label: s.label, value: s.values[spec.key] });
	if (spec.combine && spec.kind === 'list') {
		const filled = opts.filter((o) => !isEmpty('list', o.value));
		const all = combined(filled.map((o) => o.value));
		if (filled.length > 1 && !filled.some((o) => same('list', o.value, all)))
			opts.push({ id: COMBINE, label: 'All of them combined', value: all });
	}
	return opts;
}

export function pickedOption(spec: FieldSpec, value: unknown, opts: Option[]): string {
	return opts.find((o) => same(spec.kind, o.value, value))?.id ?? EDITED;
}

/** Rows for the fields some source disagrees on; the rest are listed as the same everywhere. */
export function compareRows(
	specs: FieldSpec[],
	current: Values,
	sources: Source[]
): { rows: FieldSpec[]; same: FieldSpec[] } {
	const rows: FieldSpec[] = [];
	const agree: FieldSpec[] = [];
	for (const spec of specs) {
		const have = sources.filter((s) => !isEmpty(spec.kind, s.values[spec.key]));
		if (!have.length) continue;
		if (have.every((s) => same(spec.kind, s.values[spec.key], current[spec.key]))) agree.push(spec);
		else rows.push(spec);
	}
	return { rows, same: agree };
}

/** The form value for an option: lists go back to the comma separated text the form edits. */
export function formValue(spec: FieldSpec, value: unknown): unknown {
	if (spec.kind === 'list') return spec.array ? asList(value) : asList(value).join(', ');
	return spec.kind === 'art' ? value : asText(value);
}

export function useAll(specs: FieldSpec[], draft: Values, source: Source): Values {
	const next = { ...draft };
	for (const spec of specs) {
		const v = source.values[spec.key];
		if (!isEmpty(spec.kind, v)) next[spec.key] = formValue(spec, v);
	}
	return next;
}

export function changedKeys(specs: FieldSpec[], draft: Values, original: Values): string[] {
	return specs.filter((s) => !same(s.kind, draft[s.key], original[s.key])).map((s) => s.key);
}
