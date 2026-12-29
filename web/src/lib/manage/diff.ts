export interface DiffLine {
	op: ' ' | '+' | '-';
	text: string;
}

/** Line diff by longest common subsequence. Proxy bodies are small JSON
 *  documents; past ~4M cells it degrades to remove-all/add-all. */
export function lineDiff(a: string, b: string): DiffLine[] {
	const x = a ? a.split('\n') : [];
	const y = b ? b.split('\n') : [];
	if (x.length * y.length > 4_000_000) {
		return [
			...x.map((t) => ({ op: '-' as const, text: t })),
			...y.map((t) => ({ op: '+' as const, text: t }))
		];
	}
	const n = x.length;
	const m = y.length;
	const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--)
			lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
	const out: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (x[i] === y[j]) {
			out.push({ op: ' ', text: x[i] });
			i++;
			j++;
		} else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ op: '-', text: x[i++] });
		else out.push({ op: '+', text: y[j++] });
	}
	while (i < n) out.push({ op: '-', text: x[i++] });
	while (j < m) out.push({ op: '+', text: y[j++] });
	return out;
}

function sortKeys(v: unknown): unknown {
	if (v === null || typeof v !== 'object') return v;
	if (Array.isArray(v)) return v.map(sortKeys);
	return Object.fromEntries(
		Object.keys(v as object)
			.sort()
			.map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])
	);
}

/** Pretty JSON when it parses (keys sorted for diffing), the raw text otherwise. */
export function prettyJson(input: string | object | null | undefined, sorted = false): string {
	if (input == null || input === '') return '';
	try {
		const v = typeof input === 'string' ? JSON.parse(input) : input;
		return JSON.stringify(sorted ? sortKeys(v) : v, null, 2);
	} catch {
		return String(input);
	}
}

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const SEVERITY: Record<string, string> = {
	info: 'info',
	warn: 'warning',
	warning: 'warning',
	error: 'error'
};

/** "GET error sync" → method GET, severity error, path "sync". */
export function parseProxyFilter(text: string): {
	path?: string;
	method?: string;
	severity?: string;
} {
	const path: string[] = [];
	let method: string | undefined;
	let severity: string | undefined;
	for (const term of text.split(/\s+/).filter(Boolean)) {
		if (!method && METHODS.has(term.toUpperCase())) method = term.toUpperCase();
		else if (!severity && SEVERITY[term.toLowerCase()]) severity = SEVERITY[term.toLowerCase()];
		else path.push(term);
	}
	return { path: path.join(' ') || undefined, method, severity };
}

const q = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;

/** Replays the request straight at the upstream, bypassing the proxy. */
export function upstreamCurl(log: {
	upstream_url: string | null;
	request_method: string;
	request_headers: Record<string, string> | null;
	request_body: string | null;
}): string | null {
	if (!log.upstream_url) return null;
	let host: string;
	try {
		host = new URL(log.upstream_url).host;
	} catch {
		host = '';
	}
	const lines = [`curl -v -X ${log.request_method}`];
	for (const [k, v] of Object.entries(log.request_headers ?? {})) {
		lines.push(`  -H ${q(`${k}: ${k.toLowerCase() === 'host' && host ? host : v}`)}`);
	}
	if (log.request_body) lines.push(`  -d ${q(log.request_body)}`);
	lines.push(`  ${q(log.upstream_url)}`);
	return lines.join(' \\\n');
}
