export interface ProviderField {
	key: string;
	label: string;
	field_type: string;
	required: boolean;
	description?: string | null;
	help_url?: string | null;
	default?: string | null;
	current_value?: unknown;
}

export interface ProviderLike {
	id: string;
	provider_type: string;
	enabled: boolean;
	priority: number;
	display_name: string;
	description: string;
	website: string;
	capabilities: string[];
	config_fields: ProviderField[];
}

export interface ProviderUpdate {
	enabled?: boolean;
	priority?: number;
	config?: Record<string, unknown>;
}

export type FieldDraft = string | boolean;

export function byPriority<T extends Pick<ProviderLike, 'priority' | 'display_name'>>(
	list: T[]
): T[] {
	return [...list].sort(
		(a, b) => a.priority - b.priority || a.display_name.localeCompare(b.display_name)
	);
}

const ACRONYMS: Record<string, string> = { isbn: 'ISBN', asin: 'ASIN', tv: 'TV' };

export function capabilityLabel(cap: string): string {
	const s = cap
		.split('_')
		.map((w) => ACRONYMS[w] ?? w)
		.join(' ');
	return s.charAt(0).toUpperCase() + s.slice(1);
}

const isSet = (v: unknown) => v !== null && v !== undefined && v !== '';

/** One line under the provider name: what still needs doing, or what is set. */
export function providerSummary(p: Pick<ProviderLike, 'config_fields'>): string {
	const missing = p.config_fields.filter((f) => f.required && !isSet(f.current_value));
	if (missing.length) return `Needs ${missing.map((f) => f.label).join(' and ')}`;
	const set = p.config_fields.filter((f) => f.field_type === 'secret' && isSet(f.current_value));
	if (set.length) return `${set.map((f) => f.label).join(' and ')} saved`;
	const optional = p.config_fields.filter((f) => f.field_type === 'secret');
	if (optional.length) return `${optional.map((f) => f.label).join(' and ')} optional`;
	return p.config_fields.length ? 'Optional settings' : 'No setup needed';
}

/** Secrets start blank: the saved value is never put back into the page. */
export function toDrafts(fields: ProviderField[]): Record<string, FieldDraft> {
	return Object.fromEntries(
		fields.map((f) => {
			if (f.field_type === 'boolean')
				return [f.key, f.current_value === true || f.current_value === 'true'];
			if (f.field_type === 'secret') return [f.key, ''];
			return [f.key, isSet(f.current_value) ? String(f.current_value) : ''];
		})
	);
}

/** Only changed keys go to the server (it merges config). A blank secret keeps
 *  the saved one; `clear` lists secrets the user asked to remove. */
export function configPatch(
	fields: ProviderField[],
	drafts: Record<string, FieldDraft>,
	clear: ReadonlySet<string> = new Set()
): { config?: Record<string, unknown>; errors: Record<string, string> } {
	const config: Record<string, unknown> = {};
	const errors: Record<string, string> = {};
	for (const f of fields) {
		const d = drafts[f.key];
		const cur = f.current_value;
		if (f.field_type === 'secret') {
			const v = typeof d === 'string' ? d.trim() : '';
			if (v) config[f.key] = v;
			else if (clear.has(f.key) && isSet(cur)) config[f.key] = null;
			continue;
		}
		if (f.field_type === 'boolean') {
			const was = cur === true || cur === 'true';
			if (d !== was) config[f.key] = d === true;
			continue;
		}
		const v = typeof d === 'string' ? d.trim() : '';
		const was = isSet(cur) ? String(cur) : '';
		if (v === was) continue;
		if (!v) {
			config[f.key] = null;
			continue;
		}
		if (f.field_type === 'integer') {
			if (!/^-?\d+$/.test(v)) {
				errors[f.key] = 'Enter a whole number.';
				continue;
			}
			config[f.key] = Number(v);
			continue;
		}
		if (f.field_type === 'url' && !/^https?:\/\/\S+$/i.test(v)) {
			errors[f.key] = 'Enter an address starting with http:// or https://.';
			continue;
		}
		config[f.key] = v;
	}
	return { config: Object.keys(config).length ? config : undefined, errors };
}

/** Moves one provider up or down and renumbers the list in steps of 10, so
 *  ties (several providers on the same priority) can still be ordered.
 *  Returns only the providers whose priority changes. */
export function moveUpdates(
	sorted: Pick<ProviderLike, 'id' | 'priority'>[],
	index: number,
	dir: -1 | 1
): { id: string; priority: number }[] {
	const to = index + dir;
	if (to < 0 || to >= sorted.length) return [];
	const order = [...sorted];
	[order[index], order[to]] = [order[to], order[index]];
	return order
		.map((p, i) => ({ id: p.id, priority: (i + 1) * 10, was: p.priority }))
		.filter((p) => p.priority !== p.was)
		.map(({ id, priority }) => ({ id, priority }));
}
