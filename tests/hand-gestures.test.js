// @ts-nocheck — follows the repository's dependency-free transpiled Node test harness.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/handGestures.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const { HandGestures, HandIdentity, CountryDwell, COUNTRY_DWELL_MS, cameraPoint, pinchRatio } = await import('data:text/javascript,' + encodeURIComponent(outputText));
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

test('a quick pinch releases back to pointing without selecting', () => {
	const gestures = armed();
	assert.equal(gestures.update([hand(1, 104, .2)], 150).mode, 'pinching');
	const released = gestures.update([hand(1, 104, 1)], 250);
	assert.equal(released.mode, 'pointing'); assert.equal(released.action, undefined);
	assert.equal(gestures.update([hand(1, 104, 1)], 300).action, undefined);
});

test('pinch hysteresis preserves navigation until the release threshold', () => {
	const gestures = armed();
	gestures.update([hand(1, 100, .3)], 150);
	assert.equal(gestures.update([hand(1, 100, .4)], 200).mode, 'pinching');
	assert.equal(gestures.update([hand(1, 100, .5)], 250).action, undefined);
	assert.equal(gestures.update([hand(1, 100, .6)], 300).mode, 'pointing');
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
	assert.equal(gestures.update([hand(1, 100, 1)], 300).mode, 'pointing');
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

test('two pinches take navigation priority, track identities across reordering, and require release', () => {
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

test('out-of-frame hands, stale frames, and clock reversal cancel active navigation', () => {
	for (const interruption of ['invisible', 'stale', 'reverse']) {
		const gestures = armed(); gestures.update([hand(1, 100, .2)], 150);
		assert.equal(gestures.update([hand(1, 140, .2)], 175).mode, 'panning');
		const result = gestures.update([{ ...hand(1, 140, .2), visible: interruption !== 'invisible' }],
			interruption === 'stale' ? 500 : interruption === 'reverse' ? 140 : 200);
		assert.equal(result.action, undefined, interruption);
	}
});

function advanceDwell(dwell, country, start, end) {
	let result;
	for (let time = start; time <= end; time += 200) result = dwell.update(country, time);
	return result;
}

test('country dwell requires the full ratified 1.2 seconds and exposes progress', () => {
	assert.equal(COUNTRY_DWELL_MS, 1200);
	const dwell = new CountryDwell();
	assert.equal(advanceDwell(dwell, 'China', 0, 1000).country, undefined);
	assert.equal(dwell.update('China', 1199).country, undefined);
	assert.deepEqual(dwell.update('China', 1200), { progress: 1, country: 'China' });
});

test('open-hand tremor within the same country completes selection without activating pan', () => {
	const gestures = armed(), dwell = new CountryDwell(); const selected = [];
	for (let time = 150; time <= 1500; time += 50) {
		const result = gestures.update([hand(1, time % 100 === 0 ? 80 : 120)], time);
		assert.equal(result.mode, 'pointing'); assert.equal(result.action, undefined);
		const selection = dwell.update('China', time);
		if (selection.country) selected.push(selection.country);
	}
	assert.deepEqual(selected, ['China']);
});

test('holding over a selected country fires once; leaving and returning allows reselection', () => {
	const dwell = new CountryDwell();
	assert.equal(advanceDwell(dwell, 'China', 0, 1200).country, 'China');
	assert.deepEqual(advanceDwell(dwell, 'China', 1400, 3000), { progress: 0 });
	dwell.update(null, 3200);
	assert.equal(advanceDwell(dwell, 'China', 3400, 4400).country, undefined);
	assert.equal(dwell.update('China', 4600).country, 'China');
});

test('moving into another country starts a new dwell instead of carrying progress across borders', () => {
	const dwell = new CountryDwell(); advanceDwell(dwell, 'China', 0, 1000);
	assert.equal(dwell.update('Japan', 1100).progress, 0);
	assert.equal(advanceDwell(dwell, 'Japan', 1300, 2100).country, undefined);
	assert.equal(dwell.update('Japan', 2300).country, 'Japan');
});

test('pointing at ocean or controls cancels the pending country dwell', () => {
	const dwell = new CountryDwell(); advanceDwell(dwell, 'China', 0, 800);
	assert.equal(dwell.update(null, 1000).progress, 0);
	assert.equal(advanceDwell(dwell, 'China', 1200, 2200).country, undefined);
	assert.equal(dwell.update('China', 2400).country, 'China');
});

test('pinch/pan interruption cancels progress and requires a fresh full dwell after release', () => {
	const dwell = new CountryDwell(); advanceDwell(dwell, 'China', 0, 1000); dwell.cancel();
	assert.equal(advanceDwell(dwell, 'China', 1200, 2200).country, undefined);
	assert.equal(dwell.update('China', 2400).country, 'China');
});

test('navigation or normal controls do not unlock an already selected country under the cursor', () => {
	const dwell = new CountryDwell(); advanceDwell(dwell, 'China', 0, 1200); dwell.cancel();
	assert.deepEqual(advanceDwell(dwell, 'China', 1400, 2800), { progress: 0 });
});

test('tracking reset discards dwell progress and starts a fresh selection interval', () => {
	const dwell = new CountryDwell(); advanceDwell(dwell, 'China', 0, 1000); dwell.reset();
	assert.equal(advanceDwell(dwell, 'China', 1200, 2200).country, undefined);
	assert.equal(dwell.update('China', 2400).country, 'China');
});

test('stale, reversed, or invalid timestamps cannot complete a pending dwell', () => {
	for (const interruptedTime of [1500, 900, NaN]) {
		const dwell = new CountryDwell(); advanceDwell(dwell, 'China', 0, 1000);
		assert.equal(dwell.update('China', interruptedTime).progress, 0);
	}
});

test('malformed hand coordinates or pinch values are ignored', () => {
	const gestures = armed();
	assert.equal(gestures.update([hand(1, NaN)], 150).mode, 'idle');
	assert.equal(gestures.update([hand(1, 100, Infinity)], 200).action, undefined);
});
