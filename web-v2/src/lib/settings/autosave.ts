import { buildPatch, errorText, humanizeError, type Draft, type FieldDef } from '@koblibs/ui';
import { ApiError } from '#lib/api/client.js';
import { CATALOG } from './fields.js';

export type SavePlan =
	| { kind: 'none' }
	| { kind: 'invalid'; error: string }
	| { kind: 'save'; patch: Record<string, unknown> };

/** What leaving a field with this draft in it should do. */
export function planSave(field: FieldDef, raw: unknown, draft: Draft): SavePlan {
	const { patch, errors } = buildPatch([field], { [field.key]: raw }, { [field.key]: draft });
	if (errors[field.key]) return { kind: 'invalid', error: errors[field.key] };
	return field.key in patch ? { kind: 'save', patch } : { kind: 'none' };
}

const ALL_FIELDS = CATALOG.groups.flatMap((g) => g.sections.flatMap((s) => s.fields ?? []));

/** The line under a field whose change was refused and put back. */
export function refusedLine(e: unknown): string {
	const why =
		e instanceof ApiError && e.status === 400
			? humanizeError(e.message, ALL_FIELDS)
			: errorText(e, 'The server could not save it.');
	return `Not saved, so it was put back. ${why.replace(/\.?$/, '.')}`;
}
