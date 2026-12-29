type Back = { label: string; href: string };

/** Per-page shell hints. A page is set up before the one it replaces is torn down, so each hint
 *  returns its own release: the leaving page can't clear what the arriving one asked for.
 *  Who holds what is kept outside `$state`, which a teardown reads as it was before the update. */
class Shell {
	#artPages = 0;
	#backFrom: symbol | null = null;
	#overArt = $state(false);
	#back = $state.raw<Back | null>(null);

	/** The page's art runs under the top bar, so its controls need their own backing. */
	get overArt(): boolean {
		return this.#overArt;
	}

	/** Where the phone top bar's back button goes. */
	get back(): Back | null {
		return this.#back;
	}

	runArtUnderBar(): () => void {
		this.#artPages++;
		this.#overArt = true;
		let held = true;
		return () => {
			if (!held) return;
			held = false;
			this.#overArt = --this.#artPages > 0;
		};
	}

	showBack(to: Back | null): () => void {
		const mine = (this.#backFrom = Symbol());
		this.#back = to;
		return () => {
			if (this.#backFrom === mine) this.#back = null;
		};
	}
}

export const shell = new Shell();
