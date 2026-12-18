<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { onDestroy, onMount } from 'svelte';
	import type { FoliateBook, FoliateTocItem, RelocateDetail, View } from 'foliate-js/view.js';
	import { apiFetch } from '#lib/api/client.js';
	import { bookCss, HIGHLIGHT, PAPER, type ReaderSettings } from './settings.js';
	import { readPassage, type Passage } from './listen/words.js';
	import { installKoboTextOverlay } from './kepub-overlay.js';
	import { isFixedViewport } from './layout.js';

	let {
		fileUrl,
		initialCfi,
		settings,
		onRelocate,
		onLoaded,
		onError
	}: {
		fileUrl: string;
		initialCfi?: string | null;
		settings: ReaderSettings;
		onRelocate: (d: {
			percent: number;
			cfi: string;
			chapter?: string;
			chapterHref?: string;
		}) => void;
		onLoaded: (toc: FoliateTocItem[]) => void;
		onError: (message: string) => void;
	} = $props();

	let host: HTMLDivElement;
	let view = $state<View>();

	// Taps in the middle 20% do nothing, so reaching for the toolbar can't turn a page.
	const DEAD_LO = 0.4;
	const DEAD_HI = 0.6;
	const SWIPE_MIN = 50;
	const SWIPE_MAX_Y = 100;
	let touchX = 0;
	let touchY = 0;
	// A swipe's synthetic click must not turn a second page.
	let swiped = false;

	export const next = () => view?.renderer.next();
	export const prev = () => view?.renderer.prev();
	export const goTo = (target: string) => view?.goTo(target);
	export const goToFraction = (f: number) => view?.goToFraction(f);

	// Read-aloud and read-along hooks. Ranges come from the section iframes, so
	// they are checked by shape rather than instanceof (each frame has its own Range).
	let sectionOf = new WeakMap<Document, number>();
	let marked: Document | null = null;

	const shown = () => view?.renderer.getContents?.()[0] ?? null;

	export function pageStart(): Range | null {
		const r = view?.lastLocation?.range;
		const doc = r?.startContainer.ownerDocument;
		if (!r || !doc) return null;
		const at = doc.createRange();
		at.setStart(r.startContainer, r.startOffset);
		return at;
	}

	export function read(from: Range, max: number): Passage {
		const body = from.startContainer.ownerDocument?.body;
		return body ? readPassage(body, from, max) : { text: '', words: [], last: true };
	}

	export async function nextSectionStart(): Promise<Range | null> {
		const before = shown()?.index;
		await view?.renderer.nextSection?.();
		const now = shown();
		if (!now || now.index === before) return null;
		const at = now.doc.createRange();
		at.setStart(now.doc.body, 0);
		return at;
	}

	function onScreen(r: Range): boolean {
		const v = view?.lastLocation?.range;
		if (!v) return false;
		try {
			return (
				v.compareBoundaryPoints(0 /* START_TO_START */, r) <= 0 &&
				v.compareBoundaryPoints(2 /* END_TO_END */, r) >= 0
			);
		} catch {
			// A range from another section's document.
			return false;
		}
	}

	export function reveal(r: Range) {
		if (!view || onScreen(r)) return;
		const doc = r.startContainer.ownerDocument;
		const index = doc ? sectionOf.get(doc) : undefined;
		if (doc && doc === shown()?.doc) void view.renderer.scrollToAnchor?.(r);
		else if (index !== undefined) void view.goTo(view.getCFI(index, r));
	}

	function paint(name: string, r: Range | null) {
		const doc = r?.startContainer.ownerDocument;
		const win = doc?.defaultView as (Window & typeof globalThis) | null | undefined;
		if (marked && marked !== doc) {
			const old = marked.defaultView as (Window & typeof globalThis) | null;
			old?.CSS?.highlights?.delete(HIGHLIGHT.word);
			old?.CSS?.highlights?.delete(HIGHLIGHT.passage);
		}
		if (!r || !doc || !win?.CSS?.highlights) return;
		marked = doc;
		win.CSS.highlights.set(name, new win.Highlight(r));
		reveal(r);
	}

	export function mark(word: Range | null) {
		if (!word) return clearMarks();
		paint(HIGHLIGHT.word, word);
	}

	export async function markSpan(cfi: string, next: string | undefined) {
		if (!view) return;
		try {
			const a = view.resolveCFI(cfi);
			if (shown()?.index !== a.index) await view.goTo(cfi);
			const now = shown();
			if (!now || now.index !== a.index) return;
			const start = a.anchor(now.doc);
			const span = now.doc.createRange();
			span.setStart(start.startContainer, start.startOffset);
			const b = next ? view.resolveCFI(next) : null;
			if (b && b.index === a.index) {
				const end = b.anchor(now.doc);
				span.setEnd(end.startContainer, end.startOffset);
			} else {
				const block = (
					start.startContainer.nodeType === 1
						? start.startContainer
						: start.startContainer.parentElement
				) as Element | null;
				span.setEndAfter(
					block?.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, div') ?? start.startContainer
				);
			}
			paint(HIGHLIGHT.passage, span);
		} catch {
			// A sync point the book can't resolve: keep the last highlight.
		}
	}

	export function clearMarks() {
		const win = marked?.defaultView as (Window & typeof globalThis) | null | undefined;
		win?.CSS?.highlights?.delete(HIGHLIGHT.word);
		win?.CSS?.highlights?.delete(HIGHLIGHT.passage);
		marked = null;
	}

	$effect(() => {
		const css = bookCss(settings);
		if (!view?.renderer) return;
		view.style.background = PAPER[settings.theme].bg;
		view.renderer.setStyles?.(css);
	});

	function onKey(e: KeyboardEvent) {
		if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
		if (
			(e.target as HTMLElement | null)?.closest?.(
				'input, textarea, select, [role="dialog"], [role="menu"]'
			)
		)
			return;
		if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
			e.preventDefault();
			void next();
		} else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
			e.preventDefault();
			void prev();
		}
	}

	function onTouchStart(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		touchX = e.touches[0].clientX;
		touchY = e.touches[0].clientY;
		swiped = false;
	}

	function onTouchEnd(e: TouchEvent) {
		const t = e.changedTouches[0];
		if (!t) return;
		const dx = t.clientX - touchX;
		if (Math.abs(t.clientY - touchY) > SWIPE_MAX_Y || Math.abs(dx) < SWIPE_MIN) return;
		swiped = true;
		void (dx < 0 ? next() : prev());
	}

	function turnByRatio(x: number) {
		if (x < DEAD_LO) void prev();
		else if (x > DEAD_HI) void next();
	}

	// In paginated mode the iframe spans the whole chapter; clientX is in
	// chapter coordinates, so map it back through the renderer's scroll.
	function pageRatio(clientX: number, fallbackWidth: number): number {
		const r = view?.renderer;
		if (
			r &&
			!r.scrolled &&
			typeof r.size === 'number' &&
			r.size > 0 &&
			typeof r.start === 'number'
		) {
			return (clientX - r.start) / r.size;
		}
		return clientX / fallbackWidth;
	}

	async function looksFixedLayout(book: FoliateBook): Promise<boolean> {
		const section = book.sections?.find((s) => s.linear !== 'no') ?? book.sections?.[0];
		try {
			const doc = await section?.createDocument?.();
			return isFixedViewport(doc?.querySelector('meta[name="viewport"]')?.getAttribute('content'));
		} catch {
			return false;
		}
	}

	onMount(() => {
		let cancelled = false;
		(async () => {
			try {
				const { makeBook, View } = await import('foliate-js/view.js');
				if (!customElements.get('foliate-view')) customElements.define('foliate-view', View);
				const res = await apiFetch(fileUrl);
				if (!res.ok) {
					throw new Error(
						res.status === 404
							? 'There is no readable file for this book.'
							: `The server could not send the book (${res.status}).`
					);
				}
				const blob = await res.blob();
				const book = await makeBook(
					new File([blob], 'book.epub', { type: blob.type || 'application/epub+zip' })
				);
				if (cancelled) return;
				installKoboTextOverlay(book);
				if (await looksFixedLayout(book))
					book.rendition = { ...(book.rendition ?? {}), layout: 'pre-paginated' };

				const v = document.createElement('foliate-view') as View;
				v.style.cssText = 'width:100%;height:100%;';
				v.style.setProperty('--_margin', '0px');
				v.style.setProperty('--_gap', '0%');
				// host has no Svelte-rendered children, so the runtime never reconciles what is mounted here.
				// eslint-disable-next-line svelte/no-dom-manipulating
				host.append(v);
				view = v;

				// The iframe swallows key and pointer events, so each section's
				// document gets its own listeners as it loads.
				v.addEventListener('load', ((e: CustomEvent<{ doc?: Document; index?: number }>) => {
					const doc = e.detail?.doc;
					if (!doc) return;
					if (typeof e.detail?.index === 'number') sectionOf.set(doc, e.detail.index);
					doc.addEventListener('keydown', onKey);
					doc.addEventListener('touchstart', onTouchStart, { passive: true });
					doc.addEventListener('touchend', onTouchEnd);
					doc.addEventListener('click', (ce: MouseEvent) => {
						if (doc.getSelection()?.toString()) return;
						if ((ce.target as Element | null)?.closest?.('a[href]')) return;
						if (swiped) {
							swiped = false;
							return;
						}
						turnByRatio(pageRatio(ce.clientX, doc.documentElement.clientWidth));
					});
				}) as EventListener);

				v.addEventListener('relocate', ((e: CustomEvent<RelocateDetail>) => {
					const d = e.detail;
					onRelocate({
						percent: Math.round((d.fraction ?? 0) * 10000) / 100,
						cfi: d.cfi ?? '',
						chapter: d.tocItem?.label,
						chapterHref: d.tocItem?.href
					});
				}) as EventListener);

				await v.open(book);
				v.renderer.setAttribute('flow', 'paginated');
				v.style.background = PAPER[settings.theme].bg;
				v.renderer.setStyles?.(bookCss(settings));
				onLoaded(v.book.toc ?? []);
				await v.init({ lastLocation: initialCfi ?? undefined });
			} catch (e) {
				if (!cancelled) onError(errorText(e, 'This book could not be opened.'));
			}
		})();
		return () => {
			cancelled = true;
		};
	});

	onDestroy(() => {
		// close() stops the paginator's ResizeObservers, which otherwise keep
		// firing after the element is detached.
		view?.close();
		view?.remove();
	});
</script>

<svelte:window onkeydown={onKey} />

<div
	class="surface"
	bind:this={host}
	role="presentation"
	style:background={PAPER[settings.theme].bg}
	onclick={(e) => {
		if (e.target !== host) return;
		const r = host.getBoundingClientRect();
		turnByRatio((e.clientX - r.left) / r.width);
	}}
	ontouchstart={onTouchStart}
	ontouchend={onTouchEnd}
></div>

<style>
	.surface {
		width: 100%;
		height: 100%;
		overflow: hidden;
		transition: background 0.2s;
	}
</style>
