import {
	PREFERS_LIGHT,
	shownTheme,
	THEME_COLOR,
	THEME_KEY,
	themeChoice,
	type ThemeChoice
} from '#lib/shell/theme.js';

class ThemeState {
	#device = matchMedia(PREFERS_LIGHT);
	#deviceLight = $state(this.#device.matches);
	choice = $state<ThemeChoice>(saved());
	readonly shown = $derived(shownTheme(this.choice, this.#deviceLight));
	readonly color = $derived(THEME_COLOR[this.shown]);

	constructor() {
		this.#device.addEventListener('change', (e) => {
			this.#deviceLight = e.matches;
			this.#apply();
		});
	}

	set(choice: ThemeChoice) {
		this.choice = choice;
		this.#apply();
		try {
			localStorage.setItem(THEME_KEY, choice);
		} catch {
			return;
		}
	}

	#apply() {
		document.documentElement.dataset.theme = this.shown;
	}
}

function saved(): ThemeChoice {
	try {
		return themeChoice(localStorage.getItem(THEME_KEY));
	} catch {
		return 'dark';
	}
}

export const theme = new ThemeState();
