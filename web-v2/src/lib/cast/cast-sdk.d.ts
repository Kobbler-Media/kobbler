// The slice of the Google Cast sender SDK (loaded from gstatic at runtime) that sender.ts uses.
declare namespace chrome.cast {
	enum AutoJoinPolicy {
		ORIGIN_SCOPED = 'origin_scoped'
	}
	class Image {
		constructor(url: string);
	}
	interface Error {
		code: string;
		description?: string;
	}
	namespace media {
		class SeekRequest {
			currentTime: number;
		}
		interface Media {
			play(request: null): void;
			pause(request: null): void;
			seek(request: SeekRequest, ok: () => void, failed: (e: Error) => void): void;
		}
		class MediaInfo {
			constructor(contentId: string, contentType: string);
			metadata: unknown;
			customData: unknown;
		}
		class GenericMediaMetadata {
			title?: string;
			subtitle?: string;
			images?: Image[];
		}
		class LoadRequest {
			constructor(mediaInfo: MediaInfo);
			currentTime: number;
		}
	}
}

declare namespace cast.framework {
	enum SessionState {
		SESSION_STARTED = 'SESSION_STARTED',
		SESSION_RESUMED = 'SESSION_RESUMED',
		SESSION_ENDED = 'SESSION_ENDED'
	}
	enum CastContextEventType {
		SESSION_STATE_CHANGED = 'sessionstatechanged'
	}
	interface SessionStateEventData {
		sessionState: SessionState;
	}
	interface CastDevice {
		friendlyName: string;
	}
	interface CastSession {
		getCastDevice(): CastDevice;
		getSessionState(): SessionState;
		addMessageListener(
			namespace: string,
			listener: (namespace: string, message: string) => void
		): void;
		sendMessage(namespace: string, message: unknown): Promise<void>;
		getMediaSession(): chrome.cast.media.Media | null;
		getVolume(): number;
		setVolume(level: number): Promise<void>;
		loadMedia(request: chrome.cast.media.LoadRequest): Promise<void>;
	}
	class CastContext {
		static getInstance(): CastContext;
		setOptions(options: {
			receiverApplicationId: string;
			autoJoinPolicy: chrome.cast.AutoJoinPolicy;
		}): void;
		addEventListener(
			type: CastContextEventType,
			handler: (event: SessionStateEventData) => void
		): void;
		getCurrentSession(): CastSession | null;
		requestSession(): Promise<void>;
		endCurrentSession(stopCasting: boolean): void;
	}
}

interface Window {
	chrome?: { cast?: unknown };
	cast?: { framework?: unknown };
}
