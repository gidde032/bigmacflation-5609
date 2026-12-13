// @ts-nocheck — follows the repository's dependency-free transpiled Node test harness.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/yearScrub.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const { SCRUB_ZONE, initialScrub, yearAtPosition, yearWindow, scrub, movers } = await import(
	'data:text/javascript,' + encodeURIComponent(outputText)
);

/** Hand position at the middle of a year's slot in the active zone. */
const at = (year) => SCRUB_ZONE.left + ((year - 2004) / 20) * (SCRUB_ZONE.right - SCRUB_ZONE.left);

/** Feed [mode, year] frames 50 ms apart. */
function run(frames, state = initialScrub()) {
	let time = state.time ?? 0;
	for (const [mode, year] of frames) {
		time += 50;
		state = scrub(state, { mode, fraction: year === null ? null : at(year), time }, 2004, 2024);
	}
	return state;
}

test('the active zone spans the year range and clamps outside it', () => {
	assert.equal(yearAtPosition(SCRUB_ZONE.left, 2004, 2024), 2004);
	assert.equal(yearAtPosition(SCRUB_ZONE.right, 2004, 2024), 2024);
	assert.equal(yearAtPosition(0, 2004, 2024), 2004);
	assert.equal(yearAtPosition(1, 2004, 2024), 2024);
	assert.equal(yearAtPosition(0.5, 2004, 2024), 2014);
});

test('jitter at a year boundary keeps the previous year', () => {
	const boundary = at(2010.5);
	assert.equal(yearAtPosition(boundary + 0.002, 2004, 2024, 2010), 2010);
	assert.equal(yearAtPosition(boundary - 0.002, 2004, 2024, 2011), 2011);
	assert.equal(yearAtPosition(at(2010.8), 2004, 2024, 2010), 2011);
});

test('a window needs two different years, in either order', () => {
	assert.deepEqual(yearWindow(2004, 2012), [2004, 2012]);
	assert.deepEqual(yearWindow(2012, 2004), [2004, 2012]);
	assert.equal(yearWindow(2012, 2012), null);
});

test('pinch, drag and release pins a window', () => {
	let state = run([['pointing', 2006]]);
	assert.equal(state.cursor, 2006);
	state = run([['pinching', 2006], ['panning', 2012], ['panning', 2018]], state);
	assert.equal(state.dragStart, 2006);
	assert.equal(state.window, null);
	state = run([['pointing', 2019]], state);
	assert.deepEqual(state.window, [2006, 2018], 'the end is the last year seen while pinched');
	assert.equal(state.dragStart, null);
	assert.equal(state.cursor, 2019);
});

test('the drag starts at the year shown before the pinch', () => {
	const state = run([['pointing', 2008], ['pinching', 2010]]);
	assert.equal(state.dragStart, 2008);
});

test('dragging right to left gives the same window', () => {
	const state = run([['pointing', 2020], ['pinching', 2020], ['panning', 2006], ['pointing', 2006]]);
	assert.deepEqual(state.window, [2006, 2020]);
});

test('releasing on the start year clears a pinned window', () => {
	let state = run([['pointing', 2006], ['pinching', 2006], ['panning', 2018], ['pointing', 2018]]);
	state = run([['pinching', 2018], ['pointing', 2018]], state);
	assert.equal(state.window, null);
});

test('losing the hand, two hands, or a cancelled pinch drops the drag but keeps the window', () => {
	const pinned = run([['pointing', 2006], ['pinching', 2006], ['panning', 2012], ['pointing', 2012]]);
	for (const [mode, year] of [['idle', null], ['zooming', 2015], ['release', 2015]]) {
		const state = run([['pinching', 2014], ['panning', 2020], [mode, year], ['pointing', 2020]], pinned);
		assert.deepEqual(state.window, [2006, 2012], mode);
		assert.equal(state.dragStart, null, mode);
	}
});

test('a gap in tracking drops the drag', () => {
	let state = run([['pointing', 2006], ['pinching', 2006], ['panning', 2012]]);
	state = scrub(state, { mode: 'pointing', fraction: at(2012), time: state.time + 400 }, 2004, 2024);
	assert.equal(state.window, null);
	assert.equal(state.dragStart, null);
});

// Real data: ranks by US-dollar price, as BumpChart computes them.
const [header, ...lines] = readFileSync(new URL('../bigmac_clean.csv', import.meta.url), 'utf8')
	.trim()
	.split(/\r?\n/);
const names = header.split(',');
const rows = lines.map((line) => Object.fromEntries(line.split(',').map((value, i) => [names[i], value])));

function series(region = 'All') {
	const byPlace = new Map();
	for (let year = 2004; year <= 2024; year++) {
		rows
			.filter((r) => Number(r.date) === year && (region === 'All' || r.region === region))
			.sort((a, b) => b.local_price / b.dollar_ex - a.local_price / a.dollar_ex)
			.forEach((r, i) => {
				if (!byPlace.has(r.name)) byPlace.set(r.name, { name: r.name, points: [] });
				byPlace.get(r.name).points.push({ year, rank: i + 1 });
			});
	}
	return [...byPlace.values()];
}
const summary = (list) => list.map((m) => [m.name, m.change]);

test('the default window shows the two biggest climbers and fallers', () => {
	const { climbers, fallers } = movers(series(), 2004, 2024);
	assert.deepEqual(summary(climbers), [['Uruguay', 36], ['Argentina', 20]]);
	assert.deepEqual(summary(fallers), [['Taiwan', -18], ['South Korea', -17]]);
	assert.deepEqual([climbers[0].from, climbers[0].to], [38, 2]);
});

test('places without data in both years are left out', () => {
	const everyone = movers(series(), 2004, 2024, 100);
	assert.ok(![...everyone.climbers, ...everyone.fallers].some((m) => m.name === 'Russia'));
});

test('ties at the cut-off are ordered by end rank and counted', () => {
	const made = (name, from, to) => ({ name, points: [{ year: 1, rank: from }, { year: 2, rank: to }] });
	const { climbers, fallers } = movers(
		[made('Big', 10, 1), made('Low', 9, 6), made('High', 5, 2), made('Mid', 7, 4)],
		1,
		2
	);
	assert.deepEqual(climbers.map((m) => [m.name, m.tied]), [['Big', 0], ['High', 2]]);
	assert.deepEqual(fallers, []);
});

test('a small region shows what it has', () => {
	const { climbers, fallers } = movers(series('Middle East & Africa'), 2004, 2024);
	assert.ok(climbers.length <= 2 && fallers.length <= 2);
	assert.ok(climbers.length + fallers.length > 0);
});
