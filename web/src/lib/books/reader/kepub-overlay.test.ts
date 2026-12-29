// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { installKoboTextOverlay, patchKoboTextLayer } from './kepub-overlay.js';

const page = (layer: string) =>
	`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><svg/>${layer}</body></html>`;

describe('patchKoboTextLayer', () => {
	it('leaves ordinary documents alone', () => {
		const html = page('<p>hello</p>');
		expect(patchKoboTextLayer(html)).toBe(html);
	});
	it('unhides the text layer and pins it over the page', () => {
		const out = patchKoboTextLayer(
			page('<div class="kobo-page-text" hidden="hidden" style="color:red">t</div>')
		);
		expect(out).not.toContain('hidden=');
		expect(out).toContain('color:red;position:absolute;top:0;left:0;width:100%;height:100%;');
	});
	it('is idempotent', () => {
		const once = patchKoboTextLayer(page('<div class="kobo-page-text" hidden="hidden">t</div>'));
		expect(patchKoboTextLayer(once)).toBe(once);
	});
	it('gives up on markup it cannot parse', () => {
		const bad = '<div class="kobo-page-text" hidden><p></div>';
		expect(patchKoboTextLayer(bad)).toBe(bad);
	});
});

describe('installKoboTextOverlay', () => {
	it('rewrites xhtml resources through the loader hook only', async () => {
		const target = new EventTarget();
		installKoboTextOverlay({ transformTarget: target });
		const fire = (data: unknown, type: string) => {
			const detail = { data, type };
			target.dispatchEvent(new CustomEvent('data', { detail }));
			return detail.data;
		};
		expect(
			await fire(page('<div class="kobo-page-text" hidden="">t</div>'), 'application/xhtml+xml')
		).toContain('position:absolute');
		expect(await fire('.kobo-page-text{}', 'text/css')).toBe('.kobo-page-text{}');
	});
});
