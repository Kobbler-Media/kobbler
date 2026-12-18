class Ui {
	paletteOpen = $state(false);
	paletteMode = $state<'search' | 'ask'>('search');
	paletteQuery = $state('');

	openPalette(mode: 'search' | 'ask' = 'search', query = '') {
		this.paletteMode = mode;
		this.paletteQuery = query;
		this.paletteOpen = true;
	}
}

export const ui = new Ui();
