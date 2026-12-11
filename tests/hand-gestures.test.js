// @ts-nocheck — follows the repository's dependency-free transpiled Node test harness.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/handGestures.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const { HandGestures, HandIdentity, cameraPoint, pinchRatio } = await import('data:text/javascript,' + encodeURIComponent(outputText));
const hand = (id = 1, x = 100, ratio = 1, y = 100) => ({ id, point: { x, y }, pinchRatio: ratio, visible: true });
function armed(hands = [hand()]) {
	const gestures = new HandGestures();
	gestures.update(hands, 0); gestures.update(hands, 100);
	return gestures;
}

test('mirrored cover geometry keeps center fixed and clips rather than clamps offscreen points', () => {
	const video = { x: 640, y: 480 }, viewport = { x: 720, y: 352 };
	assert.deepEqual(cameraPoint({ x: .5, y: .5 }, video, viewport), { x: 360, y: 176 });
	assert.deepEqual(cameraPoint({ x: .25, y: .5 }, video, viewport), { x: 540, y: 176 });
	assert.ok(cameraPoint({ x: .5, y: 0 }, video, viewport).y < 0);
	assert.ok(cameraPoint({ x: .5, y: 1 }, video, viewport).y > 352);
	const larger = cameraPoint({ x: .25, y: .5 }, video, { x: 1440, y: 704 });
	assert.deepEqual(larger, { x: 1080, y: 352 });
});

test('portrait camera cover geometry crops horizontally and still mirrors correctly', () => {
	assert.deepEqual(cameraPoint({ x: .5, y: .5 }, { x: 640, y: 480 }, { x: 320, y: 600 }), { x: 160, y: 300 });
	assert.ok(cameraPoint({ x: 0, y: .5 }, { x: 640, y: 480 }, { x: 320, y: 600 }).x > 320);
});

test('pinch ratio uses source aspect ratio and stays invariant with resolution', () => {
	const landmarks = Array.from({ length: 21 }, () => ({ x: .5, y: .4 }));
	landmarks[0] = { x: .5, y: .6 }; landmarks[4] = { x: .45, y: .4 };
	const ratio = pinchRatio(landmarks, { x: 640, y: 480 });
	assert.ok(Math.abs(ratio - 1 / 3) < 1e-10);
	assert.ok(Math.abs(pinchRatio(landmarks, { x: 1280, y: 960 }) - ratio) < 1e-10);
	assert.equal(pinchRatio([], { x: 640, y: 480 }), Infinity);
});

test('hand identity survives model result reordering; far-away reacquisition gets a new identity', () => {
	const identities = new HandIdentity();
	const first = identities.identify([[{ x: .2, y: .5 }], [{ x: .8, y: .5 }]]);
	const reordered = identities.identify([[{ x: .79, y: .5 }], [{ x: .21, y: .5 }]]);
	assert.equal(first[0].id, reordered[1].id); assert.equal(first[1].id, reordered[0].id);
	const newHand = identities.identify([[{ x: .5, y: 0 }]])[0];
	assert.ok(!first.some((old) => old.id === newHand.id));
	identities.reset();
	assert.notEqual(identities.identify([[{ x: .5, y: 0 }]])[0].id, newHand.id);
});

test('a quick pinch selects once at the pre-pinch pointing position', () => {
	const gestures = armed();
	assert.equal(gestures.update([hand(1, 104, .2)], 150).mode, 'pinching');
	const released = gestures.update([hand(1, 104, 1)], 250);
	assert.deepEqual(released.action, { kind: 'select', point: { x: 100, y: 100 } });
	assert.equal(gestures.update([hand(1, 104, 1)], 300).action, undefined);
});

test('hysteresis prevents repeated selection around the pinch boundary', () => {
	const gestures = armed();
	gestures.update([hand(1, 100, .3)], 150);
	assert.equal(gestures.update([hand(1, 100, .4)], 200).mode, 'pinching');
	assert.equal(gestures.update([hand(1, 100, .5)], 250).action, undefined);
	assert.equal(gestures.update([hand(1, 100, .6)], 300).action.kind, 'select');
	assert.equal(gestures.update([hand(1, 100, .4)], 350).action, undefined);
});

test('pinch drag pans and never selects on release, even after returning to its origin', () => {
	const gestures = armed();
	gestures.update([hand(1, 100, .2)], 150);
	const moved = gestures.update([hand(1, 140, .2)], 200);
	assert.equal(moved.mode, 'panning'); assert.equal(moved.action.kind, 'pan');
	gestures.update([hand(1, 100, .2)], 250);
	assert.equal(gestures.update([hand(1, 100, 1)], 300).action, undefined);
});

test('a large move on the release frame does not become a click', () => {
	const gestures = armed(); gestures.update([hand(1, 100, .2)], 150);
	assert.equal(gestures.update([hand(1, 160, 1)], 200).action, undefined);
});

test('long stationary pinches release without selecting', () => {
	const gestures = armed(); gestures.update([hand(1, 100, .2)], 150);
	for (const time of [300, 450, 600]) gestures.update([hand(1, 100, .2)], time);
	assert.equal(gestures.update([hand(1, 100, 1)], 700).action, undefined);
});

test('initially pinched hands must open before gestures can start', () => {
	const gestures = new HandGestures();
	assert.equal(gestures.update([hand(1, 100, .2)], 0).mode, 'release');
	assert.equal(gestures.update([hand(1, 100, 1)], 100).action, undefined);
	gestures.update([hand(1, 100, 1)], 200);
	gestures.update([hand(1, 100, .2)], 250);
	assert.equal(gestures.update([hand(1, 100, 1)], 300).action.kind, 'select');
});

test('tracking loss and reacquiring a pinched hand cannot select or move', () => {
	const gestures = armed(); gestures.update([hand(1, 100, .2)], 150);
	assert.equal(gestures.update([], 200).mode, 'idle');
	assert.equal(gestures.update([hand(1, 200, .2)], 250).action, undefined);
	assert.equal(gestures.update([hand(1, 200, 1)], 300).action, undefined);
});

test('losing the active hand cancels its pinch when the other hand remains', () => {
	const gestures = armed([hand(), hand(2, 300)]);
	gestures.update([hand(1, 100, .2), hand(2, 300)], 150);
	assert.equal(gestures.update([hand(2, 300, .2)], 200).mode, 'release');
	assert.equal(gestures.update([hand(2, 300, 1)], 250).action, undefined);
});

test('two pinches supersede pending selection, track identities across reordering, and require release', () => {
	const gestures = armed([hand(), hand(2, 300)]);
	gestures.update([hand(1, 100, .2), hand(2, 300)], 150);
	assert.equal(gestures.update([hand(1, 100, .2), hand(2, 300, .2)], 200).mode, 'zooming');
	const zoom = gestures.update([hand(2, 340, .2), hand(1, 60, .2)], 250);
	assert.equal(zoom.action.kind, 'zoom');
	assert.ok(zoom.action.to[0].x < zoom.action.from[0].x);
	assert.ok(zoom.action.to[1].x > zoom.action.from[1].x);
	assert.equal(gestures.update([hand(1, 60, .2), hand(2, 340, 1)], 300).mode, 'release');
	assert.equal(gestures.update([hand(1, 60, 1), hand(2, 340, 1)], 350).action, undefined);
});

test('out-of-frame hands, stale frames, and clock reversal cancel selection', () => {
	for (const interruption of ['invisible', 'stale', 'reverse']) {
		const gestures = armed(); gestures.update([hand(1, 100, .2)], 150);
		const result = gestures.update([{ ...hand(1, 100, 1), visible: interruption !== 'invisible' }],
			interruption === 'stale' ? 500 : interruption === 'reverse' ? 140 : 200);
		assert.equal(result.action, undefined, interruption);
	}
});

test('malformed hand coordinates or pinch values are ignored', () => {
	const gestures = armed();
	assert.equal(gestures.update([hand(1, NaN)], 150).mode, 'idle');
	assert.equal(gestures.update([hand(1, 100, Infinity)], 200).action, undefined);
});
