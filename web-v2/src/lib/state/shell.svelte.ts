/** Per-page shell hints. Reset on navigation by the page that set them. */
class Shell {
	/** The page's art runs under the top bar, so its controls need their own backing. */
	overArt = $state(false);
	/** Where the phone top bar's back button goes; detail heroes set it. */
	back = $state<{ label: string; href: string } | null>(null);

	reset() {
		this.overArt = false;
		this.back = null;
	}
}

export const shell = new Shell();
