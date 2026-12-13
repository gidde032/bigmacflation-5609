import type { Landmark } from './handGestures';

export type TrackingFrame = { landmarks: Landmark[][]; time: number; width: number; height: number };
export type TrackingCallbacks = {
	onState: (state: 'camera' | 'model' | 'running' | 'paused') => void;
	onFrame: (frame: TrackingFrame) => void;
	onError: (message: string) => void;
};
// About two seconds of results at 20 fps that arrive too late to use.
export const STALE_RESULT_LIMIT = 40;

export function cameraError(error: unknown): string {
	const name = error instanceof Error ? error.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access was denied. Allow camera access in your browser, then try again.';
	if (name === 'NotFoundError') return 'No camera was found. Connect a webcam, then try again.';
	if (name === 'NotReadableError') return 'The camera is busy or unavailable. Close other camera apps, then try again.';
	return 'Camera mode could not start. Try again in Chrome with an available webcam.';
}

/** Owns one stream, one worker and one in-flight frame, including late permission replies. */
export class HandTracking {
	private generation = 0;
	private stream: MediaStream | undefined;
	private worker: Worker | undefined;
	private animation = 0;
	private watchdog: ReturnType<typeof setTimeout> | undefined;
	private busy = false;
	private staleResults = 0;
	private running = false;
	private paused = false;
	private lastFrame = -Infinity;
	private lastVideoTime = -1;
	private frameSize = { width: 0, height: 0 };

	constructor(private video: HTMLVideoElement, private assets: string, private callbacks: TrackingCallbacks) {}

	async start() {
		this.stop();
		const generation = this.generation;
		if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof Worker === 'undefined'
			|| typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
			this.callbacks.onError('Camera mode needs Chrome on HTTPS or localhost. You can still use the normal map controls.');
			return;
		}
		this.callbacks.onState('camera');
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
				facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }
			} });
			if (generation !== this.generation) { stream.getTracks().forEach((track) => track.stop()); return; }
			this.stream = stream;
			for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => {
				if (generation === this.generation) this.fail('The camera disconnected. Connect it and try again.');
			});
			this.video.srcObject = stream;
			await this.video.play();
			if (generation !== this.generation) return;
			this.callbacks.onState('model');
			const worker = new Worker(new URL('./handTracking.worker.ts', import.meta.url), { type: 'module' });
			this.worker = worker;
			worker.onerror = () => { if (generation === this.generation) this.fail('The hand tracker could not load. Try again; normal map controls still work.'); };
			worker.onmessage = (event) => {
				if (generation !== this.generation) return;
				clearTimeout(this.watchdog);
				if (event.data.type === 'error') {
					console.error('Hand tracking:', event.data.message);
					this.fail('The hand tracker could not run. Try again; normal map controls still work.');
				} else if (event.data.type === 'ready') {
					this.running = true;
					this.callbacks.onState(this.paused ? 'paused' : 'running');
					this.schedule(generation);
				} else if (event.data.type === 'result') {
					this.busy = false;
					if (this.paused) return;
					if (performance.now() - event.data.time <= 250) {
						this.staleResults = 0;
						this.callbacks.onFrame({ landmarks: event.data.landmarks, time: event.data.time, ...this.frameSize });
					} else if (++this.staleResults >= STALE_RESULT_LIMIT) {
						this.fail('Hand tracking is too slow on this device. Normal map controls still work.');
					}
				}
			};
			this.watchdog = setTimeout(() => this.fail('The hand tracker took too long to load. Try again on a faster connection.'), 45000);
			worker.postMessage({ type: 'init', assets: new URL(this.assets, window.location.href).href });
		} catch (error) {
			if (generation === this.generation) this.fail(cameraError(error));
		}
	}

	pause(paused: boolean) {
		this.paused = paused;
		if (paused) cancelAnimationFrame(this.animation);
		else if (this.running) this.schedule(this.generation);
		if (this.running) this.callbacks.onState(paused ? 'paused' : 'running');
	}

	stop() {
		this.generation++;
		cancelAnimationFrame(this.animation);
		clearTimeout(this.watchdog);
		this.worker?.terminate(); this.worker = undefined;
		this.stream?.getTracks().forEach((track) => track.stop()); this.stream = undefined;
		this.video.pause(); this.video.srcObject = null;
		this.running = false; this.busy = false; this.paused = false; this.staleResults = 0;
		this.lastFrame = -Infinity; this.lastVideoTime = -1;
	}

	private fail(message: string) { this.stop(); this.callbacks.onError(message); }

	private schedule(generation: number) {
		cancelAnimationFrame(this.animation);
		if (this.paused || !this.running || generation !== this.generation) return;
		this.animation = requestAnimationFrame((time) => {
			this.schedule(generation);
			if (this.busy || time - this.lastFrame < 50 || this.video.readyState < 2
				|| this.video.currentTime === this.lastVideoTime) return;
			this.busy = true; this.lastFrame = time; this.lastVideoTime = this.video.currentTime;
			this.frameSize = { width: this.video.videoWidth, height: this.video.videoHeight };
			this.watchdog = setTimeout(() => this.fail('Hand tracking stopped responding. Try camera mode again.'), 10000);
			void createImageBitmap(this.video).then((bitmap) => {
				if (generation !== this.generation) { bitmap.close(); return; }
				if (this.paused) { bitmap.close(); this.busy = false; clearTimeout(this.watchdog); return; }
				this.worker!.postMessage({ type: 'frame', bitmap, time }, [bitmap]);
			}).catch(() => {
				if (generation === this.generation) this.fail('The camera frame could not be read. Try camera mode again.');
			});
		});
	}
}
