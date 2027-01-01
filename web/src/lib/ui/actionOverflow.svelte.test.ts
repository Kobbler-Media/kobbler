// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ActionOverflow } from './actionOverflow.svelte.js';

let stop = () => {};
beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		}
	);
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(160);
});
afterEach(() => {
	stop();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const icon = (name: string) => `<svg class="${name}"></svg>`;

async function row() {
	const el = document.createElement('div');
	el.innerHTML = `<a>Play</a><button>${icon('plus')} Watchlist</button>`;
	const overflow = new ActionOverflow();
	stop = overflow.watch(el);
	el.append(document.createElement('i'));
	await vi.waitFor(() => expect(overflow.hidden[0]?.label).toBe('Watchlist'));
	return { overflow, el, button: el.querySelector('button')! };
}

it('shows the icon a hidden action has now, though its name is the same', async () => {
	const { overflow, button } = await row();
	button.querySelector('svg')!.outerHTML = icon('check');
	await vi.waitFor(() => expect(overflow.hidden[0].icon?.getAttribute('class')).toBe('check'));
});

it('runs the button that is there now', async () => {
	const { overflow, button } = await row();
	const next = button.cloneNode(true) as HTMLButtonElement;
	const clicked = vi.fn();
	next.addEventListener('click', clicked);
	button.replaceWith(next);
	await new Promise((r) => setTimeout(r));
	overflow.hidden[0].run();
	expect(clicked).toHaveBeenCalledOnce();
});

it('settles when nothing changed', async () => {
	const { overflow, el } = await row();
	const before = overflow.hidden;
	el.append(document.createTextNode(' '));
	await new Promise((r) => setTimeout(r));
	expect(overflow.hidden).toBe(before);
});

it('keeps the same two buttons out on a wide row, and leaves the progress bar alone', async () => {
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(5000);
	const el = document.createElement('div');
	el.innerHTML =
		'<a>Resume</a><button>Want</button><button>Watchlist</button><button>Trailer</button><div role="presentation"></div>';
	const overflow = new ActionOverflow();
	stop = overflow.watch(el);
	el.append(document.createElement('i'));
	await vi.waitFor(() => expect(overflow.hidden.map((h) => h.label)).toContain('Trailer'));
	expect(overflow.hidden.map((h) => h.label)).not.toContain('Watchlist');
	expect(el.querySelector<HTMLElement>('[role=presentation]')!.hidden).toBe(false);
});

it('keeps two under the lead on a phone, and says where the middle of the lead is', async () => {
	const el = document.createElement('div');
	el.style.flexWrap = 'wrap';
	el.innerHTML =
		'<a>Stream</a><button>Want</button><button>Watchlist</button><button>Trailer</button>';
	document.body.append(el);
	const overflow = new ActionOverflow();
	stop = overflow.watch(el);
	el.append(document.createElement('i'));
	await vi.waitFor(() => expect(overflow.hidden.map((h) => h.label)).toContain('Trailer'));
	expect(overflow.hidden.map((h) => h.label)).not.toContain('Watchlist');
	expect(el.style.getPropertyValue('--lead')).toBe('100px');
	el.remove();
});
