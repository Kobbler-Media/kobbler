import {
	endSession,
	getDeviceName,
	getVolume,
	initCastSdk,
	isSdkReady,
	loadMedia,
	onMessage,
	onStateChange,
	requestSession,
	seekMedia,
	sendMessage,
	setPlaying,
	setVolume
} from './sender.js';
import type {
	CastMessage,
	InitSessionPayload,
	ReceiverStatus,
	ReceiverTracks
} from './messages.js';

export type CastEpisode = Extract<CastMessage, { type: 'EPISODE_CHANGED' }>['payload'];

/** Cast availability and the receiver's last reported state. */
class CastState {
	available = $state(false);
	connected = $state(false);
	deviceName = $state<string | null>(null);
	media = $state<ReceiverStatus | null>(null);
	tracks = $state.raw<ReceiverTracks | null>(null);
	volume = $state(1);
	/** Where the receiver last was: kept past the session so playback can carry on from there. */
	lastTime: number | null = null;
	/** The receiver went on to another episode by itself. */
	onEpisode: ((e: CastEpisode) => void) | null = null;
	/** A video is about to take the receiver from whatever played there. */
	onVideo: (() => void) | null = null;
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
			if (!connected) return this.forget();
			this.volume = getVolume();
			if (resumed) sendMessage({ type: 'STATUS_REQUEST' });
		});
		onMessage((msg) => {
			if (msg.type === 'STATUS_RESPONSE') this.media = msg.payload;
			else if (msg.type === 'POSITION_UPDATE')
				this.media = { ...this.media, volume: this.volume, ...msg.payload };
			else if (msg.type === 'TRACKS') this.tracks = msg.payload;
			else if (msg.type === 'EPISODE_CHANGED') this.onEpisode?.(msg.payload);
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
		this.tracks = null;
	}

	load(payload: InitSessionPayload, position: number) {
		this.onVideo?.();
		this.lastTime = null;
		this.tracks = null;
		loadMedia(payload, position);
	}

	toggle() {
		if (!this.media) return;
		setPlaying(!this.media.playing);
		this.media = { ...this.media, playing: !this.media.playing };
	}

	seek(to: number) {
		if (!this.media) return;
		const t = Math.min(this.media.duration || to, Math.max(0, to));
		this.media = { ...this.media, currentTime: t };
		seekMedia(t);
	}

	setVolume(level: number) {
		this.volume = Math.min(1, Math.max(0, level));
		setVolume(this.volume);
	}

	askTracks() {
		sendMessage({ type: 'TRACKS_REQUEST' });
	}

	setSubtitle(id: number | null) {
		sendMessage({ type: 'SUBTITLE_CHANGE', payload: { trackId: id } });
		if (this.tracks) this.tracks = { ...this.tracks, activeSubtitleId: id };
	}

	setAudio(streamIndex: number) {
		sendMessage({ type: 'AUDIO_SWITCH', payload: { streamIndex } });
		if (this.tracks) this.tracks = { ...this.tracks, activeAudioIndex: streamIndex };
	}

	device(): string | null {
		return getDeviceName();
	}
}

export const castState = new CastState();
