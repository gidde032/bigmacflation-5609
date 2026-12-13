// @ts-nocheck — follows the repository's dependency-free transpiled Node test harness.
// PR #15 correctness review (P2): exercise the real gesture interpreter and year scrubber together.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
	const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
		compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
	});
	return import('data:text/javascript,' + encodeURIComponent(outputText));
}
const { HandGestures } = await load('../src/lib/handGestures.ts');
const { SCRUB_ZONE, initialScrub, scrub } = await load('../src/lib/yearScrub.ts');
const at = (year) => SCRUB_ZONE.left + (year - 2004) / 20 * (SCRUB_ZONE.right - SCRUB_ZONE.left);
const hand = (id, year, closed = false) => ({ id, point: { x: at(year) * 300, y: 100 }, pinchRatio: closed ? 0.1 : 0.8, visible: true });

function session() {
	const gestures = new HandGestures();
	let state = initialScrub(), time = 0;
	return {
		frame(hands) {
			time += 50;
			const result = gestures.update(hands, time);
			state = scrub(state, { mode: result.mode, fraction: result.cursor ? result.cursor.x / 300 : null, handId: result.handId ?? null, time }, 2004, 2024);
			return state;
		}
	};
}

test('PR #15 correctness P2: a stationary secondary-hand pinch does not borrow the first hand’s year', () => {
	const s = session();
	for (let i = 0; i < 4; i++) s.frame([hand(1, 2006), hand(2, 2018)]);
	const pinched = s.frame([hand(1, 2006), hand(2, 2018, true)]);
	assert.equal(pinched.dragStart, 2018);
	const released = s.frame([hand(2, 2018), hand(1, 2006)]);
	assert.equal(released.window, null);
});

test('PR #15 correctness P2: hand reordering preserves the same hand’s pre-pinch anchor', () => {
	const s = session();
	for (let i = 0; i < 4; i++) s.frame([hand(1, 2006), hand(2, 2018)]);
	assert.equal(s.frame([hand(2, 2018), hand(1, 2008, true)]).dragStart, 2006);
	let state;
	for (let i = 0; i < 8; i++) state = s.frame([hand(1, 2012, true), hand(2, 2018)]);
	assert.equal(state.cursor, 2012);
	state = s.frame([hand(2, 2018), hand(1, 2012)]);
	assert.deepEqual(state.window, [2006, 2012]);
});
