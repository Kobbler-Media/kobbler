// Every API wrapper must hit a route the backend actually registers, with the
// right method. Routes are read from the Rust router source so this fails as
// soon as either side drifts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const REPO = join(import.meta.dirname, '../../../..');
const RUST_SRC = [join(REPO, 'api/src'), join(REPO, 'crates')];

interface Route {
	method: string;
	re: RegExp;
	path: string;
}

function rustFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((n) => {
		const p = join(dir, n);
		return statSync(p).isDirectory() ? rustFiles(p) : n.endsWith('.rs') ? [p] : [];
	});
}

function loadRoutes(): Route[] {
	const routes: Route[] = [];
	const prefixes = [''];
	const sources = RUST_SRC.flatMap(rustFiles).map((f) => readFileSync(f, 'utf8'));
	for (const src of sources) {
		for (const m of src.matchAll(/\.nest\(\s*"([^"]+)"/g)) prefixes.push(m[1]);
	}
	for (const src of sources) {
		let at = 0;
		while ((at = src.indexOf('.route(', at)) !== -1) {
			let depth = 0;
			let end = at + 6;
			for (; end < src.length; end++) {
				if (src[end] === '(') depth++;
				else if (src[end] === ')' && --depth === 0) break;
			}
			const body = src.slice(at + 7, end);
			at = end;
			const path = body.match(/^\s*"([^"]+)"/)?.[1];
			if (!path) continue;
			const methods = [...body.matchAll(/(?:^|[.:\s(])(get|post|put|patch|delete)\(/g)].map((x) =>
				x[1].toUpperCase()
			);
			const bases = path.startsWith('/api') || path.startsWith('/health') ? [''] : prefixes;
			for (const b of bases) {
				const full = b + path;
				const re = new RegExp(
					'^' + full.replace(/\{\*[^}]+\}/g, '.*').replace(/\{[^}]+\}/g, '[^/]+') + '$'
				);
				for (const method of methods) routes.push({ method, re, path: full });
			}
		}
	}
	return routes;
}

const routes = loadRoutes();
const calls: { fn: string; method: string; url: string }[] = [];
let current = '';

vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
	calls.push({ fn: current, method: (init?.method ?? 'GET').toUpperCase(), url: String(url) });
	return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
});
vi.stubGlobal(
	'EventSource',
	class {
		close() {}
		addEventListener() {}
	}
);

// Eager, so compiling the modules counts as setup and not against the test's time limit.
const modules = import.meta.glob<Record<string, unknown>>(
	['./*.ts', '!./*.test.ts', '!./index.ts', '!./client.ts', '!./config.ts', '!./types.ts'],
	{ eager: true }
);

function matches(method: string, url: string): boolean {
	const path = url.split('?')[0];
	return routes.some((r) => r.method === method && r.re.test(path));
}

describe('API wrappers match backend routes', () => {
	it('parses a sane number of routes', () => {
		expect(routes.length).toBeGreaterThan(400);
	});

	it('every wrapper calls a registered method + path', async () => {
		const bad: string[] = [];
		for (const [file, mod] of Object.entries(modules)) {
			for (const [name, fn] of Object.entries(mod)) {
				if (typeof fn !== 'function' || /^[A-Z]/.test(name)) continue;
				current = `${file}:${name}`;
				const before = calls.length;
				const args = Array.from({ length: Math.max(fn.length, 3) }, (_, i) =>
					i === 0 ? 'id1' : 'x'
				);
				let ret: unknown;
				try {
					ret = (fn as (...a: unknown[]) => unknown)(...args);
					if (ret instanceof Promise) ret = await ret.catch(() => undefined);
				} catch {
					continue;
				}
				for (const c of calls.slice(before)) {
					if (c.url.startsWith('/api') && !matches(c.method, c.url))
						bad.push(`${current} ${c.method} ${c.url}`);
				}
				if (typeof ret === 'string' && ret.startsWith('/api') && !matches('GET', ret)) {
					bad.push(`${current} (url) GET ${ret}`);
				}
			}
		}
		expect(bad).toEqual([]);
	});
});

afterAll(() => vi.unstubAllGlobals());
