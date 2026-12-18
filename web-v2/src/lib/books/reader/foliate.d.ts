declare module 'foliate-js/view.js' {
	export interface FoliateTocItem {
		label: string;
		href: string;
		subitems?: FoliateTocItem[];
	}

	export interface FoliateSection {
		linear?: string;
		createDocument?: () => Promise<Document>;
	}

	export interface FoliateBook {
		sections?: FoliateSection[];
		/** Loader hook: a `data` event per resource; listeners may replace detail.data. */
		transformTarget?: EventTarget;
		/** layout 'pre-paginated' selects the fixed-layout renderer. */
		rendition?: { layout?: string; viewport?: string };
		toc?: FoliateTocItem[];
		metadata?: { title?: string; language?: string };
	}

	export interface RelocateDetail {
		fraction?: number;
		cfi?: string;
		range?: Range;
		tocItem?: { label?: string; href?: string };
	}

	export function makeBook(file: File | string): Promise<FoliateBook>;

	export class View extends HTMLElement {
		open(book: FoliateBook): Promise<void>;
		init(opts?: { lastLocation?: string }): Promise<void>;
		goTo(target: string): Promise<void>;
		goToFraction(frac: number): Promise<void>;
		close(): void;
		isFixedLayout?: boolean;
		lastLocation?: { range?: Range | null; cfi?: string } | null;
		resolveCFI(cfi: string): {
			index: number;
			anchor: (doc: Document) => Range;
		};
		getCFI(index: number, range?: Range): string;
		renderer: {
			next(): Promise<void>;
			prev(): Promise<void>;
			nextSection?(): Promise<void>;
			getContents?(): { index: number; doc: Document }[];
			scrollToAnchor?(anchor: Range | Node, select?: boolean): Promise<void>;
			setAttribute(name: string, value: string): void;
			setStyles?(styles: string | [string, string]): void;
			size?: number;
			start?: number;
			scrolled?: boolean;
		};
		book: FoliateBook;
	}
}

declare module 'foliate-js/epubcfi.js' {
	export function compare(a: string, b: string): number;
}
