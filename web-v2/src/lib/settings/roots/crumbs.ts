export interface Crumb {
	name: string;
	path: string;
}

export function crumbs(path: string): Crumb[] {
	const out: Crumb[] = [{ name: '/', path: '/' }];
	let acc = '';
	for (const part of path.split('/').filter(Boolean)) {
		acc += '/' + part;
		out.push({ name: part, path: acc });
	}
	return out;
}
