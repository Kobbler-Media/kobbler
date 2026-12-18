export interface AudioGraph {
	ctx: AudioContext;
	gain: GainNode;
	compressor: DynamicsCompressorNode;
	analyser: AnalyserNode;
}

// createMediaElementSource captures an element for good: a second call throws
// and a closed context leaves the element silent. So each element gets exactly
// one graph for its whole life, and nothing ever closes it (fix-list #13).
const graphs = new WeakMap<object, AudioGraph>();

export function graphFor(
	el: HTMLMediaElement,
	create: () => AudioContext | null
): AudioGraph | null {
	const known = graphs.get(el);
	if (known) return known;
	const ctx = create();
	if (!ctx) return null;
	const source = ctx.createMediaElementSource(el);
	const gain = ctx.createGain();
	const compressor = ctx.createDynamicsCompressor();
	const analyser = ctx.createAnalyser();
	analyser.fftSize = 2048;
	source.connect(gain);
	gain.connect(compressor);
	compressor.connect(analyser);
	analyser.connect(ctx.destination);
	const graph = { ctx, gain, compressor, analyser };
	graphs.set(el, graph);
	return graph;
}

export function applyNightMode(c: DynamicsCompressorNode, on: boolean) {
	if (on) {
		c.threshold.value = -24;
		c.knee.value = 30;
		c.ratio.value = 12;
		c.attack.value = 0.003;
		c.release.value = 0.25;
	} else {
		c.threshold.value = 0;
		c.ratio.value = 1;
	}
}

export function rms(samples: Float32Array): number {
	let sum = 0;
	for (const s of samples) sum += s * s;
	return Math.sqrt(sum / (samples.length || 1));
}
