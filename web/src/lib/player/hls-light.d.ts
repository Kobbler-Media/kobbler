// hls.js ships no typings for its light entry; it exports the same API.
declare module 'hls.js/light' {
	export * from 'hls.js';
	export { default } from 'hls.js';
}
