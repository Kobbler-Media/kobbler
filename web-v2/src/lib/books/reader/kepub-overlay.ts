/**
 * koblibs' KEPUB generation 3 turns a full-page-background KF8 page into SVG
 * artwork plus a `hidden` text layer stacked after it, below the fold of the
 * fixed-layout viewport, so foliate renders the art and never the text. The
 * layer's blocks are positioned against the same 600x914 box as the SVG, so
 * unhiding it and pinning it over the page lines it up 1:1, and it scales
 * with the page under foliate's transform.
 *
 * Applied through foliate's loader hook (a `data` event on
 * book.transformTarget per resource), before the section becomes the
 * iframe's blob URL. section.createDocument() reads the zip untouched.
 */
const LAYER = 'kobo-page-text';
const OVERLAY = 'position:absolute;top:0;left:0;width:100%;height:100%;';

export function patchKoboTextLayer(html: string): string {
	if (!html.includes(LAYER)) return html;
	const doc = new DOMParser().parseFromString(html, 'application/xhtml+xml');
	if (doc.querySelector('parsererror')) return html;
	const layers = doc.querySelectorAll(`.${LAYER}`);
	if (layers.length === 0) return html;
	for (const layer of layers) {
		const style = layer.getAttribute('style');
		if (style?.includes(OVERLAY)) continue;
		layer.removeAttribute('hidden');
		layer.setAttribute('style', style ? `${style};${OVERLAY}` : OVERLAY);
	}
	return new XMLSerializer().serializeToString(doc);
}

export function installKoboTextOverlay(book: { transformTarget?: EventTarget }): void {
	book.transformTarget?.addEventListener('data', (event: Event) => {
		const detail = (event as CustomEvent).detail as { data: unknown; type: string } | undefined;
		if (!detail) return;
		detail.data = Promise.resolve(detail.data).then((data) => {
			if (typeof data !== 'string') return data;
			if (detail.type !== 'application/xhtml+xml' && detail.type !== 'text/html') return data;
			return patchKoboTextLayer(data);
		});
	});
}
