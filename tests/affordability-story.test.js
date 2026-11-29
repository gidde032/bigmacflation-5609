// @ts-nocheck
// Dependency-free tests for src/lib/affordabilityStory.ts. TypeScript (already a dev dependency)
// strips the types so the module runs on every supported Node version.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = process.cwd();
const source = readFileSync(resolve(root, 'src/lib/affordabilityStory.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const story = await import('data:text/javascript,' + encodeURIComponent(outputText));
const {
	STAGE_SEQUENCE,
	STEP_STARTS,
	STAGE_B_STARTS,
	STORY_STEPS,
	NOTES,
	CALLOUTS,
	STAGES,
	FILL_MS,
	STAGGER_MS,
	CAMERA_MS,
	affordabilityRanking,
	bodyText,
	changedChannels,
	isRevealedIn,
	placeLabel,
	planTransition,
	revealDelay,
	revealOrder,
	stageView,
	stepFromProgress
} = story;

function parseCsv(path) {
	const [header, ...lines] = readFileSync(resolve(root, path), 'utf8').trim().split(/\r?\n/);
	const columns = header.split(',');
	return lines.map((line) => {
		const values = line.split(',');
		const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
		return {
			...row,
			date: Number(row.date),
			local_price: Number(row.local_price),
			GDP_local: Number(row.GDP_local)
		};
	});
}

const rows = parseCsv('bigmac_clean.csv');
const perDay = (row) => row.GDP_local / 365 / row.local_price;
const ranking = affordabilityRanking(rows, 2004, 2024);
const byName = new Map(ranking.map((item) => [item.name, item]));
const rowFor = (name, year) => rows.find((row) => row.name === name && row.date === year);
const fixed = (value, digits) => value.toFixed(digits);
const signedPercent = (ratio) => {
	const value = Math.round((ratio - 1) * 100);
	return (value < 0 ? '−' : '+') + Math.abs(value) + '%';
};
const stepCopy = (step) => bodyText(STORY_STEPS[step - 1].body);

test('stepFromProgress maps every threshold boundary and clamps out-of-range values', () => {
	const cases = [
		[-25, 1, 'a'],
		[0, 1, 'a'],
		[19.999, 1, 'a'],
		[100, 5, 'b'],
		[140, 5, 'b'],
		[Number.NaN, 1, 'a']
	];
	for (const [step, start] of Object.entries(STEP_STARTS)) {
		if (start > 0) cases.push([start - 0.001, Number(step) - 1, Number(step) - 1 === 1 ? 'a' : 'b']);
		cases.push([start, Number(step), 'a']);
	}
	for (const [step, start] of Object.entries(STAGE_B_STARTS)) {
		cases.push([start - 0.001, Number(step), 'a']);
		cases.push([start, Number(step), 'b']);
	}
	for (const [progress, step, stage] of cases) {
		assert.deepEqual(stepFromProgress(progress), { step, stage }, 'progress ' + progress);
	}
});

test('stepFromProgress walks the stage sequence in order and back', () => {
	const seen = [];
	for (let progress = 0; progress <= 100; progress += 0.5) {
		const state = stepFromProgress(progress);
		const key = state.step + state.stage;
		if (seen.at(-1) !== key) seen.push(key);
	}
	assert.deepEqual(seen, STAGE_SEQUENCE.map((state) => state.step + state.stage));
	const reversed = [];
	for (let progress = 100; progress >= 0; progress -= 0.5) {
		const state = stepFromProgress(progress);
		const key = state.step + state.stage;
		if (reversed.at(-1) !== key) reversed.push(key);
	}
	assert.deepEqual(reversed, [...seen].reverse());
});

test('each stage change moves one channel; callouts only follow it', () => {
	for (let index = 1; index < STAGE_SEQUENCE.length; index += 1) {
		const previous = stageView(STAGE_SEQUENCE[index - 1]);
		const next = stageView(STAGE_SEQUENCE[index]);
		const changes = changedChannels(previous, next);
		const main = [changes.reveal, changes.camera, changes.controls].filter(Boolean).length;
		const label = JSON.stringify(STAGE_SEQUENCE[index]);
		assert.ok(main <= 1, label + ' changes more than one of reveal, camera, controls');
		assert.ok(main === 1 || changes.calloutsEnter, label + ' changes nothing');

		const plan = planTransition(previous, next);
		if (changes.calloutsExit) assert.ok(plan.fillDelay >= 200 && plan.cameraDelay >= 200, label + ' must wait for leaving callouts');
		if (changes.calloutsEnter && changes.camera) {
			assert.ok(plan.calloutDelay >= plan.cameraDelay + 750, label + ' callouts must wait for the camera');
		}
		assert.deepEqual(planTransition(previous, next, true), {
			fillDelay: 0,
			cameraDelay: 0,
			controlsDelay: 0,
			calloutDelay: 0
		});
	}
	assert.equal(stageView({ step: 5, stage: 'b' }).controls, true);
	for (const state of STAGE_SEQUENCE.slice(0, -1)) assert.equal(stageView(state).controls, false);
});

test('skips and reversals stay sequential: exits, then fills, then camera, then entries', () => {
	const views = Object.entries(STAGES);
	for (const [fromKey, previous] of views) {
		for (const [toKey, next] of views) {
			if (fromKey === toKey) continue;
			const label = fromKey + ' → ' + toKey;
			const changes = changedChannels(previous, next);
			const plan = planTransition(previous, next);
			const leaving = changes.calloutsExit || (previous.controls && !next.controls);
			// Unlocking uses the short explore-mode fill; story stages use the 400 ms fill.
			const fillEnd = plan.fillDelay + (changes.reveal ? (next.controls ? 150 : FILL_MS) : 0);
			const cameraEnd = plan.cameraDelay + (changes.camera ? CAMERA_MS : 0);
			if (leaving) assert.ok(plan.fillDelay >= 200, label + ': fills wait for leaving elements');
			if (changes.reveal && changes.camera) {
				assert.ok(plan.cameraDelay >= fillEnd, label + ': camera waits for the fills');
			}
			if (changes.calloutsEnter) {
				assert.ok(plan.calloutDelay >= Math.max(fillEnd, cameraEnd), label + ': callouts enter last');
			}
			if (next.controls && !previous.controls) {
				assert.ok(plan.controlsDelay >= Math.max(plan.fillDelay, cameraEnd), label + ': controls unlock last');
			}
		}
	}
	// Scrolling up from 3a to 2b hides the harder places before the China callout enters.
	const back = planTransition(STAGES['3a'], STAGES['2b']);
	assert.ok(back.calloutDelay >= FILL_MS);
	// A full skip 1a → 3b reveals with the stagger before the camera moves.
	const skip = planTransition(STAGES['1a'], STAGES['3b']);
	assert.equal(skip.cameraDelay, FILL_MS + STAGGER_MS);
	assert.equal(skip.calloutDelay, FILL_MS + STAGGER_MS + CAMERA_MS);
	// Relocking from explore after the reader changed years and zoomed: controls leave, fills, then camera.
	const relock = planTransition(STAGES['5b'], STAGES['5a'], false, { fillChanges: true, cameraMoves: true });
	assert.ok(relock.fillDelay >= 200);
	assert.ok(relock.cameraDelay >= relock.fillDelay + FILL_MS);
	// Explore year changes re-plan to zero delays.
	assert.equal(planTransition(STAGES['5b'], STAGES['5b']).fillDelay, 0);
});

test('unrevealed places keep their change out of the tooltip and aria-label', () => {
	const easier = 2.5;
	const harder = 0.67;
	const summary = { name: 'Japan', price: 'p', gdp: 'g', bigMacs: 'b' };
	const label = (change) => placeLabel({ ...summary, change });

	// Explore mode (no story view) reveals every place.
	assert.equal(isRevealedIn(null, harder), true);
	assert.equal(isRevealedIn(null, undefined), true);

	// Stage 1a reveals nothing; 2a reveals easier places only; 3a adds harder places.
	for (const change of [easier, harder, 1, undefined]) assert.equal(isRevealedIn(STAGES['1a'], change), false);
	assert.equal(isRevealedIn(STAGES['2a'], easier), true);
	assert.equal(isRevealedIn(STAGES['2a'], harder), false);
	assert.equal(isRevealedIn(STAGES['3a'], harder), true);
	assert.equal(isRevealedIn(STAGES['3a'], undefined), false, 'Places without both years stay unrevealed');

	const hidden = label(undefined);
	assert.equal(hidden, 'Japan. Big Mac local price: p. GDP per capita per day: g. Big Macs per day: b.');
	assert.ok(!hidden.includes('Change'), 'An unrevealed label leaves out the change');
	assert.equal(label('−32.7% harder'), hidden + ' Change: −32.7% harder.');

	// The map component reads the change only through the reveal check.
	const map = readFileSync(resolve(root, 'src/lib/components/AffordabilityMap.svelte'), 'utf8');
	assert.match(map, /change: isRevealed\(entity\) \? changeText\(entity\) : undefined/);
	assert.match(map, /label: placeLabel\(summary\)/);
	assert.match(map, /\{#if tipDetails\.change !== undefined\}\s*<p><b>Change:<\/b>/);
});

test('revealOrder ranks by |log2(change)| ascending with name tie-breaks', () => {
	const entities = [
		{ name: 'Big gain', change: 4 },
		{ name: 'Small gain', change: 1.1 },
		{ name: 'Beta', change: 2 },
		{ name: 'Alpha', change: 2 },
		{ name: 'Loss', change: 0.5 },
		{ name: 'Tiny loss', change: 0.9 },
		{ name: 'No data', change: undefined },
		{ name: 'Flat', change: 1 }
	];
	assert.deepEqual([...revealOrder(entities, 'easier').entries()], [
		['Small gain', 0],
		['Alpha', 1],
		['Beta', 2],
		['Big gain', 3]
	]);
	assert.deepEqual([...revealOrder(entities, 'harder').entries()], [
		['Tiny loss', 0],
		['Loss', 1]
	]);
	// A halving and a doubling have the same size; the tie breaks by name across groups too.
	const mirrored = revealOrder([{ name: 'B', change: 0.5 }, { name: 'A', change: 0.5 }], 'harder');
	assert.deepEqual([...mirrored.keys()], ['A', 'B']);
	assert.equal(revealDelay(0, 4), 0);
	assert.equal(revealDelay(3, 4), 800);
	assert.equal(revealDelay(0, 1), 0);
});

test('story copy matches bigmac_clean.csv for 2004 → 2024 at the displayed precision', () => {
	assert.equal(ranking.length, 37, 'places with both years');
	const easier = ranking.filter((item) => item.change > 1);
	const harder = ranking.filter((item) => item.change < 1);
	assert.equal(easier.length, 25);
	assert.equal(harder.length, 12);
	assert.ok(stepCopy(2).includes('In 25 of 37 places'));

	const china = byName.get('China');
	assert.equal(fixed(china.start, 1), '2.8');
	assert.equal(fixed(china.end, 1), '10.0');
	assert.equal(signedPercent(china.change), '+251%');
	assert.equal(fixed(china.change, 1), '3.5');
	const chinaStart = rowFor('China', 2004);
	const chinaEnd = rowFor('China', 2024);
	assert.equal(fixed(chinaEnd.GDP_local / chinaStart.GDP_local, 1), '8.5');
	assert.equal(fixed(chinaEnd.local_price / chinaStart.local_price, 1), '2.4');
	assert.ok(stepCopy(2).includes('2.8 Big Macs in 2004 and 10.0 in 2024, 3.5 times as many'));
	assert.ok(stepCopy(2).includes('grew 8.5 times') && stepCopy(2).includes('2.4x growth'));
	assert.equal(CALLOUTS.china.text, 'China ×3.5');

	const japan = byName.get('Japan');
	assert.equal(fixed(japan.start, 1), '43.4');
	assert.equal(fixed(japan.end, 1), '29.2');
	assert.equal(signedPercent(japan.change), '−33%');
	assert.equal(signedPercent(rowFor('Japan', 2024).local_price / rowFor('Japan', 2004).local_price), '+77%');
	assert.equal(signedPercent(rowFor('Japan', 2024).GDP_local / rowFor('Japan', 2004).GDP_local), '+19%');
	const asiaPacific = ranking.filter((item) => item.region === 'Asia-Pacific');
	assert.equal(asiaPacific.at(-1).name, 'Japan', 'largest drop among Asia-Pacific');
	assert.ok(stepCopy(3).includes('Japan fell 33%, the largest drop in Asia-Pacific'));
	assert.ok(stepCopy(3).includes('menu price rose 77%') && stepCopy(3).includes('rose only 19%'));

	const taiwan = byName.get('Taiwan');
	assert.equal(signedPercent(taiwan.change), '+108%');
	assert.equal(rowFor('Taiwan', 2004).local_price, 75);
	assert.equal(rowFor('Taiwan', 2024).local_price, 75);
	assert.ok(stepCopy(3).includes('NT$75 for 20 years') && stepCopy(3).includes('affordability rose 108%'));
	assert.equal(signedPercent(byName.get('South Korea').change), '+50%');
	assert.ok(stepCopy(3).includes('South Korea rose 50%'));

	const indonesia = byName.get('Indonesia');
	assert.equal(fixed(indonesia.start, 1), '1.7');
	assert.equal(fixed(indonesia.end, 1), '5.3');
	assert.equal(signedPercent(indonesia.change), '+204%');
	assert.ok(stepCopy(4).includes('1.7 Big Macs in 2004 and 5.3 in 2024, an increase of 204%'));

	const expected = {
		Philippines: '+59%',
		Singapore: '+39%',
		Malaysia: '+17%',
		Thailand: '+13%',
		'New Zealand': '+18%',
		Australia: '−2%'
	};
	for (const [name, text] of Object.entries(expected)) {
		assert.equal(signedPercent(byName.get(name).change), text, name);
	}
	assert.ok(stepCopy(4).includes('The Philippines (+59%), Singapore (+39%), Malaysia (+17%), and Thailand (+13%)'));
	assert.ok(stepCopy(4).includes('New Zealand rose 18%') && stepCopy(4).includes('(−2%)'));

	const calloutText = Object.fromEntries(Object.values(CALLOUTS).map((callout) => [callout.id, callout.text]));
	assert.deepEqual(calloutText, {
		china: 'China ×3.5',
		taiwan: 'Taiwan +108%',
		'south-korea': 'South Korea +50%',
		japan: 'Japan −33%',
		indonesia: 'Indonesia +204%'
	});
	// The ranking helper must agree with a direct recomputation.
	assert.equal(byName.get('China').end, perDay(chinaEnd));
	assert.equal(ranking[0].rank, 1);
});

test('every note is referenced once, in order', () => {
	const references = STORY_STEPS.flatMap((step) =>
		step.body.filter((part) => typeof part !== 'string').map((part) => part.note)
	);
	assert.deepEqual(references, NOTES.map((note) => note.id));
	assert.deepEqual(references, [1, 2, 3, 4]);
});
