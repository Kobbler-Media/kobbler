import {
	endSession,
	getDeviceName,
	initCastSdk,
	isSdkReady,
	loadMedia,
	onMessage,
	onStateChange,
	requestSession,
	sendMessage
} from './sender.js';
import type { InitSessionPayload, ReceiverStatus } from './messages.js';

/** Cast availability and the receiver's last reported state. */
class CastState {
	available = $state(false);
	connected = $state(false);
	deviceName = $state<string | null>(null);
	media = $state<ReceiverStatus | null>(null);
	/** Where the receiver last was: kept past the session so local playback carries on from there. */
	lastTime: number | null = null;
	private started = false;

	/** Loads the sender SDK once; without a receiver app id there is nothing to cast to. */
	async init(receiverAppId: string | null | undefined): Promise<void> {
		if (this.started || !receiverAppId) return;
		this.started = true;
		this.available = await initCastSdk(receiverAppId);
		if (!this.available) return;
		onStateChange((connected, deviceName, resumed) => {
			this.connected = connected;
			this.deviceName = deviceName;
			if (!connected) this.forget();
			else if (resumed) sendMessage({ type: 'STATUS_REQUEST' });
		});
		onMessage((msg) => {
			if (msg.type === 'STATUS_RESPONSE') this.media = msg.payload;
			else if (msg.type === 'POSITION_UPDATE')
				this.media = { ...msg.payload, volume: this.media?.volume ?? 1 };
		});
	}

	request(): Promise<boolean> {
		return isSdkReady() ? requestSession() : Promise.resolve(false);
	}

	end() {
		endSession();
		this.connected = false;
		this.deviceName = null;
		this.forget();
	}

	private forget() {
		if (this.media) this.lastTime = this.media.currentTime;
		this.media = null;
	}

	load(payload: InitSessionPayload, position: number) {
		this.lastTime = null;
		loadMedia(payload, position);
	}

	device(): string | null {
		return getDeviceName();
	}
}

export const castState = new CastState();
