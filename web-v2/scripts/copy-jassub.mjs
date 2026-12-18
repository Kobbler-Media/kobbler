// jassub loads its worker, wasm and fallback font by URL at runtime, so they
// have to be served as static files rather than bundled.
import { cpSync, mkdirSync, existsSync } from 'node:fs';

const src = 'node_modules/jassub/dist';
if (existsSync(src)) {
	mkdirSync('static/jassub', { recursive: true });
	for (const f of ['wasm/jassub-worker.js', 'wasm/jassub-worker.wasm', 'default.woff2']) {
		if (existsSync(`${src}/${f}`)) cpSync(`${src}/${f}`, `static/jassub/${f.split('/').pop()}`);
	}
}
