import { toasts } from '@koblibs/ui';
import * as api from '#lib/api/index.js';
import { audio } from '#lib/state/audio.svelte.js';
import { BookCast } from './bookCast.svelte.js';
import { remote } from './remote.js';
import { onMessage, onStateChange, sendMessage, setPlaying } from './sender.js';
import { castState } from './state.svelte.js';

export const bookCast = new BookCast({
	player: audio,
	cast: castState,
	send: sendMessage,
	setPlaying,
	createToken: async () => (await api.createPlaybackToken(24)).token,
	revoke: (token) => void api.revokePlaybackToken(token).catch(() => {}),
	leaveVideo: () => remote.lost(),
	tell: (message, error) => (error ? toasts.error(message, error) : toasts.show(message)),
	origin: location.origin,
	store: sessionStorage,
	now: () => Date.now()
});

onMessage((msg) => bookCast.receive(msg));
onStateChange((connected, _device, resumed) => void bookCast.connection(connected, resumed));
castState.onVideo = () => bookCast.release();
