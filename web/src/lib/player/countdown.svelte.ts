/** Whole seconds left before something happens by itself. */
export class Countdown {
	left = $state<number | null>(null);
	private timer: ReturnType<typeof setInterval> | null = null;

	start(seconds: number, done: () => void) {
		this.stop();
		this.left = seconds;
		this.timer = setInterval(() => {
			this.left = (this.left ?? 1) - 1;
			if (this.left > 0) return;
			this.stop();
			done();
		}, 1000);
	}

	stop() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		this.left = null;
	}
}
