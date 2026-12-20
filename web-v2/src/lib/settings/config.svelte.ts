import { invalidate } from '$app/navigation';
import { must } from '#lib/api/load.js';
import {
	getSystemConfig,
	updateSystemConfig,
	type SystemConfig,
	type SystemConfigUpdate
} from '#lib/api/settings.js';

/** Topic loads depend on this, so status lines follow a changed setting. */
export const TOPIC_DATA = 'settings:topic';

class ServerConfig {
	#value = $state.raw<SystemConfig | null>(null);
	#queue: Promise<unknown> = Promise.resolve();

	/** Set by the settings layout load, before any settings page renders. */
	get value(): SystemConfig {
		if (!this.#value) throw new Error('settings were read before they loaded');
		return this.#value;
	}

	async load() {
		this.#value = await must(getSystemConfig());
	}

	/** One save at a time: each answer is the whole config, so an older one landing
	 *  late would put a newer change back on screen. */
	save(patch: SystemConfigUpdate): Promise<void> {
		const run = this.#queue.then(async () => {
			this.#value = { ...this.value, ...(await updateSystemConfig(patch)) };
			void invalidate(TOPIC_DATA);
		});
		this.#queue = run.catch(() => {});
		return run;
	}
}

export const serverConfig = new ServerConfig();
