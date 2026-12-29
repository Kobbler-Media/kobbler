/** Runs one job at a time. Whatever was asked for last runs next, and anything between is dropped. */
export class Latest<T> {
	private waiting: { value: T } | null = null;
	private running = false;

	constructor(private run: (value: T) => Promise<void>) {}

	async ask(value: T): Promise<void> {
		this.waiting = { value };
		if (this.running) return;
		this.running = true;
		try {
			while (this.waiting) {
				const { value: next } = this.waiting as { value: T };
				this.waiting = null;
				await this.run(next);
			}
		} finally {
			this.running = false;
		}
	}
}
