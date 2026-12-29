// Fails the build when private hosts or dev-only code leak into the public bundle.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const banned = [/10\.0\.0\./, /luckystrike/, /dbrain/, /oldug/, /_dev-api/];
const hits = [];
function walk(dir, skip) {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (p === skip) continue;
		if (statSync(p).isDirectory()) walk(p, skip);
		else if (/\.(js|html|css|json)$/.test(name)) {
			const text = readFileSync(p, 'utf8');
			for (const re of banned) if (re.test(text)) hits.push(`${p}: ${re}`);
		}
	}
}
// kobapp's build is made elsewhere and names the folder it was made in.
walk('build', 'build/player');
if (hits.length) {
	console.error('Bundle check failed:\n' + hits.join('\n'));
	process.exit(1);
}
