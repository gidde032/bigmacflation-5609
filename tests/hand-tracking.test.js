// @ts-nocheck — browser globals are deliberately replaced by lifecycle test doubles.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const location = new URL('../src/lib/handTracking.ts', import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(location, 'utf8'), {
	compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const { HandTracking, cameraError, STALE_RESULT_LIMIT } = await import('data:text/javascript,' + encodeURIComponent(
	outputText.replaceAll('import.meta.url', JSON.stringify(location.href))));
const flush = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };

function environment(t) {
	const frames = new Map(), workers = [], states = [], results = [], errors = [];
	const originals = new Map(); let nextFrame = 0;
	const globals = {
		window: { isSecureContext: true, location: { href: 'https://example.com/bigmacflation-5609/' } },
		navigator: { mediaDevices: { getUserMedia: async () => makeStream() } },
		OffscreenCanvas: class {},
		Worker: class {
			messages = []; terminated = false;
			constructor(url) { this.url = url; workers.push(this); }
			postMessage(message) { this.messages.push(message); }
			emit(data) { this.onmessage?.({ data }); }
			terminate() { this.terminated = true; }
		},
		requestAnimationFrame: (callback) => { const id = ++nextFrame; frames.set(id, callback); return id; },
		cancelAnimationFrame: (id) => frames.delete(id),
		createImageBitmap: async () => ({ closed: false, close() { this.closed = true; } })
	};
	for (const [key, value] of Object.entries(globals)) {
		originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
		Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
	}
	const video = { srcObject: null, currentTime: 0, readyState: 4, videoWidth: 640, videoHeight: 480,
		play: async () => {}, pause() {} };
	const controller = new HandTracking(video, '/bigmacflation-5609/handtracking', {
		onState: (state) => states.push(state), onFrame: (frame) => results.push(frame), onError: (message) => errors.push(message)
	});
	t.after(() => {
		controller.stop();
		for (const [key, descriptor] of originals) {
			if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
		}
	});
	const pump = (time) => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(time); };
	return { controller, video, workers, states, results, errors, pump };
}
function makeStream() {
	const track = new EventTarget(); track.readyState = 'live'; track.stop = () => { track.readyState = 'ended'; };
	return { getTracks: () => [track], getVideoTracks: () => [track], track };
}

test('late camera permission after shutdown releases the stream and never starts a worker', async (t) => {
	const e = environment(t), permission = deferred(), stream = makeStream();
	navigator.mediaDevices.getUserMedia = () => permission.promise;
	const starting = e.controller.start(); e.controller.stop(); permission.resolve(stream); await starting;
	assert.equal(stream.track.readyState, 'ended'); assert.equal(e.video.srcObject, null); assert.equal(e.workers.length, 0);
});

test('a newer camera startup owns the stream when permission replies arrive out of order', async (t) => {
	const e = environment(t), first = deferred(), second = deferred(), a = makeStream(), b = makeStream();
	let requests = 0; navigator.mediaDevices.getUserMedia = () => (++requests === 1 ? first : second).promise;
	const old = e.controller.start(), current = e.controller.start();
	second.resolve(b); await current; first.resolve(a); await old;
	assert.equal(e.video.srcObject, b); assert.equal(a.track.readyState, 'ended'); assert.equal(b.track.readyState, 'live');
	assert.equal(e.workers.length, 1);
	assert.equal(e.workers[0].messages[0].assets, 'https://example.com/bigmacflation-5609/handtracking');
});

test('only one frame is in flight; results unblock scheduling and shutdown ignores late replies', async (t) => {
	const e = environment(t); await e.controller.start(); const worker = e.workers[0];
	worker.emit({ type: 'ready' }); const time = performance.now(); e.pump(time); await flush();
	e.video.currentTime = .1; e.pump(time + 60); await flush();
	assert.equal(worker.messages.filter((message) => message.type === 'frame').length, 1);
	worker.emit({ type: 'result', landmarks: [], time: performance.now() });
	assert.equal(e.results.length, 1); e.pump(time + 120); await flush();
	assert.equal(worker.messages.filter((message) => message.type === 'frame').length, 2);
	const stream = e.video.srcObject; e.controller.stop(); worker.emit({ type: 'result', landmarks: [], time: performance.now() });
	assert.equal(e.results.length, 1); assert.equal(stream.track.readyState, 'ended'); assert.equal(worker.terminated, true);
});

test('paused and stale results cannot issue gesture frames', async (t) => {
	const e = environment(t); await e.controller.start(); const worker = e.workers[0]; worker.emit({ type: 'ready' });
	e.controller.pause(true); worker.emit({ type: 'result', landmarks: [], time: performance.now() });
	assert.equal(e.results.length, 0); assert.equal(e.states.at(-1), 'paused');
	e.controller.pause(false); worker.emit({ type: 'result', landmarks: [], time: performance.now() - 300 });
	assert.equal(e.results.length, 0); assert.equal(e.states.at(-1), 'running');
});

test('a bitmap resolving during pause is closed and never transferred', async (t) => {
	const e = environment(t), bitmap = deferred(), image = { closed: false, close() { this.closed = true; } };
	globalThis.createImageBitmap = () => bitmap.promise;
	await e.controller.start(); const worker = e.workers[0]; worker.emit({ type: 'ready' }); e.pump(performance.now());
	e.controller.pause(true); bitmap.resolve(image); await flush();
	assert.equal(image.closed, true); assert.equal(worker.messages.length, 1);
});

test('a bitmap from an old session cannot unlock a newer session’s pending frame', async (t) => {
	const e = environment(t), old = deferred(), current = deferred(); let captures = 0;
	globalThis.createImageBitmap = () => (++captures === 1 ? old : current).promise;
	await e.controller.start(); e.workers[0].emit({ type: 'ready' }); e.pump(performance.now());
	await e.controller.start(); e.workers[1].emit({ type: 'ready' }); const time = performance.now(); e.pump(time);
	const image = { closed: false, close() { this.closed = true; } }; old.resolve(image); await flush();
	e.video.currentTime = .1; e.pump(time + 60); await flush();
	assert.equal(captures, 2); assert.equal(image.closed, true);
	current.resolve({ close() {} }); await flush();
	assert.equal(e.workers[1].messages.filter((message) => message.type === 'frame').length, 1);
});

test('model failure and camera disconnection release both stream and worker', async (t) => {
	const e = environment(t); await e.controller.start(); const first = e.video.srcObject;
	e.workers[0].emit({ type: 'error', message: 'model failure' });
	assert.equal(e.video.srcObject, null); assert.equal(first.track.readyState, 'ended'); assert.equal(e.workers[0].terminated, true);
	await e.controller.start(); const second = e.video.srcObject; second.track.dispatchEvent(new Event('ended'));
	assert.equal(second.track.readyState, 'ended'); assert.equal(e.video.srcObject, null); assert.equal(e.errors.length, 2);
});

test('permission errors explain recovery and insecure origins never request the camera', async (t) => {
	const e = environment(t); let requests = 0;
	navigator.mediaDevices.getUserMedia = async () => { requests++; throw new DOMException('denied', 'NotAllowedError'); };
	await e.controller.start(); assert.match(e.errors[0], /denied/); assert.equal(e.workers.length, 0);
	window.isSecureContext = false; await e.controller.start(); assert.equal(requests, 1); assert.match(e.errors.at(-1), /HTTPS/);
	assert.match(cameraError(new DOMException('missing', 'NotFoundError')), /No camera/);
});

test('consistently late results stop tracking with an error instead of failing silently', async (t) => {
	const e = environment(t); await e.controller.start(); const worker = e.workers[0]; worker.emit({ type: 'ready' });
	worker.emit({ type: 'result', landmarks: [], time: performance.now() - 300 });
	worker.emit({ type: 'result', landmarks: [], time: performance.now() });
	assert.equal(e.results.length, 1); assert.equal(e.errors.length, 0);
	for (let i = 0; i < STALE_RESULT_LIMIT; i++) worker.emit({ type: 'result', landmarks: [], time: performance.now() - 300 });
	assert.equal(e.results.length, 1); assert.match(e.errors.at(-1), /too slow/);
});
