import type { Snippet } from 'svelte';

/** Per-page shell hints: pages with hero art set overArt so the top bar stays
 *  transparent until the hero scrolls away, and may supply a title for the
 *  solid bar. Reset on navigation by the page that set them. */
class Shell {
	overArt = $state(false);
	solidAfter = $state(380);
	title = $state<Snippet | undefined>(undefined);
	/** Where the phone top bar's back button goes; detail heroes set it. */
	back = $state<{ label: string; href: string } | null>(null);

	reset() {
		this.overArt = false;
		this.solidAfter = 380;
		this.title = undefined;
		this.back = null;
	}
}

export const shell = new Shell();
