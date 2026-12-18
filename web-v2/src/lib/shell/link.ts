import { resolve } from '$app/paths';
import type { RouteId, RouteParams } from '$app/types';

type StripGroups<S extends string> = S extends `${infer A}/(${string})${infer B}`
	? StripGroups<`${A}${B}`>
	: S;
type Bare = { [K in RouteId]: StripGroups<K> extends '' ? '/' : StripGroups<K> }[RouteId];
type IdOf<B extends Bare> = {
	[K in RouteId]: (StripGroups<K> extends '' ? '/' : StripGroups<K>) extends B ? K : never;
}[RouteId];

export type StaticRoute = { [K in Bare]: K extends `${string}[${string}` ? never : K }[Bare];
export type ParamRoute = Exclude<Bare, StaticRoute>;

type Query = Record<string, string | number | undefined>;

function withQuery(path: string, query?: Query): string {
	if (!query) return path;
	const qs = new URLSearchParams();
	for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') qs.set(k, String(v));
	const s = qs.toString();
	return s ? `${path}?${s}` : path;
}

/** Base-path-aware href for a route without params, typed against the route
 *  manifest (layout groups left out), so a dead link fails svelte-check. */
export function link(id: StaticRoute, query?: Query): string {
	return withQuery((resolve as (id: string) => string)(id), query);
}

/** As link(), for a route with params: route('/movies/[id]', { id }). */
export function route<B extends ParamRoute>(
	id: B,
	params: RouteParams<IdOf<B>>,
	query?: Query
): string {
	return withQuery(
		(resolve as (id: string, p: Record<string, string>) => string)(
			id,
			params as Record<string, string>
		),
		query
	);
}
