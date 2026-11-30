// @ts-nocheck
// Dependency-free tests for src/lib/priceStory.ts (Viz 1 scrollytelling). TypeScript (already a
// dev dependency) strips the types so the module runs on every supported Node version.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = process.cwd();
const source = readFileSync(resolve(root, 'src/lib/priceStory.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const story = await import('data:text/javascript,' + encodeURIComponent(outputText));
const {
	ANNOTATIONS,
	DIM_MS,
	DRAW_MS,
	EXIT_MS,
	EXPLORE_INTRO,
	FEATURED,
	LABEL_MS,
	PRICE_END,
	PRICE_START,
	PRICE_STEPS,
	PRICE_TAKEAWAY,
	RANK_ROWS,
	STEP_STARTS,
	STEP_VIEWS,
	changedChannels,
	dodge,
	ordinal,
	planTransition,
	stepFromProgress
} = story;

// Rank every year the way src/lib/bumpData.ts does: USD price = local price ÷ exchange rate,
// region All, 1 = most expensive.
function parseCsv(path) {
	const [header, ...lines] = readFileSync(resolve(root, path), 'utf8').trim().split(/\r?\n/);
	const columns = header.split(',');
	return lines.map((line) => {
		const values = line.split(',');
		const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
		const local = Number(row.local_price);
		return { ...row, date: Number(row.date), local_price: local, usd: local / Number(row.dollar_ex) };
	});
}

const rows = parseCsv('bigmac_clean.csv').filter((row) => row.date >= PRICE_START && row.date <= PRICE_END);
const ranks = new Map();
const countByYear = new Map();
for (let year = PRICE_START; year <= PRICE_END; year += 1) {
	const list = rows.filter((row) => row.date === year).sort((a, b) => b.usd - a.usd);
	countByYear.set(year, list.length);
	list.forEach((row, index) => ranks.set(row.name + '|' + year, { ...row, rank: index + 1 }));
}
const at = (name, year) => ranks.get(name + '|' + year);
const rise = (name) => at(name, PRICE_START).rank - at(name, PRICE_END).rank;
const money = (value) => '$' + value.toFixed(2);
const percent = (from, to) => Math.round((to / from - 1) * 100);
const stepBody = (step) => PRICE_STEPS[step - 1].body;

test('stepFromProgress maps every threshold boundary and clamps out-of-range values', () => {
	const cases = [
		[-25, 1],
		[0, 1],
		[100, 4],
		[140, 4],
		[Number.NaN, 1]
	];
	for (const [step, start] of Object.entries(STEP_STARTS)) {
		if (start > 0) cases.push([start - 0.001, Number(step) - 1]);
		cases.push([start, Number(step)]);
	}
	for (const [progress, step] of cases) assert.equal(stepFromProgress(progress), step, 'progress ' + progress);
});

test('stepFromProgress walks the steps in order and back', () => {
	const forward = [];
	for (let progress = 0; progress <= 100; progress += 0.5) {
		const step = stepFromProgress(progress);
		if (forward.at(-1) !== step) forward.push(step);
	}
	assert.deepEqual(forward, [1, 2, 3, 4]);
	const backward = [];
	for (let progress = 100; progress >= 0; progress -= 0.5) {
		const step = stepFromProgress(progress);
		if (backward.at(-1) !== step) backward.push(step);
	}
	assert.deepEqual(backward, [4, 3, 2, 1]);
	assert.equal(PRICE_STEPS.length, 4);
	PRICE_STEPS.forEach((item, index) => assert.equal(item.step, index + 1));
});

test('step views only feature story countries, with fixed and unique colour slots', () => {
	const names = FEATURED.map((item) => item.name);
	assert.deepEqual(names, ['Uruguay', 'Poland', 'South Korea', 'Taiwan', 'Japan']);
	assert.deepEqual(
		FEATURED.map((item) => item.slot),
		[0, 1, 2, 6, 7]
	);
	for (const [step, view] of Object.entries(STEP_VIEWS)) {
		for (const name of view.featured) assert.ok(names.includes(name), `step ${step}: ${name} is not featured`);
		for (const id of view.annotations) assert.ok(ANNOTATIONS[id], `step ${step}: missing annotation ${id}`);
	}
	assert.deepEqual(STEP_VIEWS[1], { dim: false, featured: [], annotations: [] });
	assert.deepEqual(STEP_VIEWS[2].featured, ['Uruguay', 'Poland']);
	assert.deepEqual(STEP_VIEWS[3].featured, ['South Korea', 'Taiwan', 'Japan']);
	assert.deepEqual(STEP_VIEWS[4].featured, ['Japan']);
	for (const step of [2, 3, 4]) assert.equal(STEP_VIEWS[step].dim, true);
	// Point annotations sit on a featured line of their step.
	for (const view of Object.values(STEP_VIEWS)) {
		for (const id of view.annotations) {
			const { anchor } = ANNOTATIONS[id];
			if ('name' in anchor) assert.ok(view.featured.includes(anchor.name), id + ' anchors to a shown line');
		}
	}
});

test('every step change is sequenced: exits, dim, draw, labels, then annotations', () => {
	const views = Object.entries(STEP_VIEWS);
	for (const [fromKey, previous] of views) {
		for (const [toKey, next] of views) {
			if (fromKey === toKey) continue;
			const label = fromKey + ' → ' + toKey;
			const changes = changedChannels(previous, next);
			const plan = planTransition(previous, next);
			assert.ok(plan.dimDelay <= plan.drawDelay, label + ': dim before draw');
			assert.ok(plan.drawDelay <= plan.labelDelay, label + ': draw before labels');
			assert.ok(plan.labelDelay <= plan.annotationDelay, label + ': labels before annotations');
			if (changes.linesExit || changes.annotationsExit) {
				assert.ok(plan.dimDelay >= EXIT_MS, label + ': leaving elements finish first');
			}
			if (changes.dim && changes.linesEnter) {
				assert.ok(plan.drawDelay >= plan.dimDelay + DIM_MS, label + ': draw waits for the dim');
			}
			if (changes.linesEnter) {
				assert.ok(plan.labelDelay >= plan.drawDelay + DRAW_MS, label + ': labels wait for the draw');
				assert.ok(plan.annotationDelay >= plan.labelDelay + LABEL_MS, label + ': annotations come last');
			} else {
				assert.equal(plan.labelDelay, plan.drawDelay, label + ': no draw time when nothing enters');
			}
			assert.deepEqual(planTransition(previous, next, true), {
				dimDelay: 0,
				drawDelay: 0,
				labelDelay: 0,
				annotationDelay: 0
			});
		}
	}
	// 1 → 2: dim, draw, labels, box.
	const first = planTransition(STEP_VIEWS[1], STEP_VIEWS[2]);
	assert.deepEqual(first, {
		dimDelay: 0,
		drawDelay: DIM_MS,
		labelDelay: DIM_MS + DRAW_MS,
		annotationDelay: DIM_MS + DRAW_MS + LABEL_MS
	});
	// 3 → 4: Japan stays drawn, so the callouts follow the exits directly.
	const japan = planTransition(STEP_VIEWS[3], STEP_VIEWS[4]);
	assert.equal(japan.annotationDelay, EXIT_MS);
	// The first plan (no previous view) has no delays.
	assert.equal(planTransition(null, STEP_VIEWS[3]).annotationDelay, 0);
});

test('ordinal and dodge helpers', () => {
	const expected = {
		1: '1st',
		2: '2nd',
		3: '3rd',
		4: '4th',
		11: '11th',
		12: '12th',
		13: '13th',
		21: '21st',
		22: '22nd',
		23: '23rd',
		37: '37th',
		38: '38th',
		111: '111th'
	};
	for (const [n, text] of Object.entries(expected)) assert.equal(ordinal(Number(n)), text);

	assert.deepEqual(dodge([10, 50, 90], 12), [10, 50, 90], 'spaced labels stay put');
	assert.deepEqual(dodge([30, 20, 25], 12), [44, 20, 32], 'order kept, gaps enforced, input order returned');
	assert.deepEqual(dodge([], 12), []);
});

test('story copy matches bigmac_clean.csv for 2004 → 2024 at the displayed precision', () => {
	assert.equal(PRICE_START, 2004);
	assert.equal(PRICE_END, 2024);
	for (let year = 2004; year <= 2022; year += 1) assert.equal(countByYear.get(year), 38, 'places in ' + year);
	assert.equal(countByYear.get(2023), 37);
	assert.equal(countByYear.get(2024), 37);
	assert.equal(RANK_ROWS, 38);
	assert.ok(at('Russia', 2022), 'Russia has 2022 data');
	assert.equal(at('Russia', 2023), undefined, 'Russia ends in 2022');

	// Step 2: risers.
	const uruguay = [at('Uruguay', 2004), at('Uruguay', 2024)];
	assert.deepEqual([uruguay[0].rank, uruguay[1].rank], [38, 2]);
	assert.deepEqual(uruguay.map((row) => money(row.usd)), ['$1.00', '$7.06']);
	const movers = [...new Set(rows.map((row) => row.name))]
		.filter((name) => at(name, PRICE_START) && at(name, PRICE_END))
		.map((name) => ({ name, rise: rise(name) }))
		.sort((a, b) => b.rise - a.rise);
	assert.equal(movers[0].name, 'Uruguay', 'largest climb of any place');
	assert.equal(movers[0].rise, 36);
	const poland = [at('Poland', 2004), at('Poland', 2024)];
	assert.deepEqual([poland[0].rank, poland[1].rank], [28, 13]);
	assert.deepEqual(poland.map((row) => money(row.usd)), ['$1.63', '$5.12']);
	assert.ok(poland[1].usd / poland[0].usd > 3, 'more than tripled');
	assert.ok(stepBody(2).includes('(38th, $1.00)') && stepBody(2).includes('($7.06), a climb of 36 places'));
	assert.ok(stepBody(2).includes('Poland rose 15 places, from 28th to 13th'));
	assert.ok(stepBody(2).includes('more than tripled ($1.63 to $5.12)'));

	// Step 3: fallers. All three are among the five largest drops.
	const fallers = { 'South Korea': [7, 24, 49], Taiwan: [19, 37, 4], Japan: [17, 29, 34] };
	const largestDrops = movers.slice(-5).map((item) => item.name);
	for (const [name, [start, end, usdPercent]] of Object.entries(fallers)) {
		assert.equal(at(name, 2004).rank, start, name + ' 2004 rank');
		assert.equal(at(name, 2024).rank, end, name + ' 2024 rank');
		assert.equal(percent(at(name, 2004).usd, at(name, 2024).usd), usdPercent, name + ' USD change');
		assert.ok(largestDrops.includes(name), name + ' is among the largest drops');
	}
	assert.ok(stepBody(3).includes('South Korea fell 17 places (7th to 24th), Taiwan 18 (19th to 37th), and Japan 12 (17th to 29th)'));
	assert.ok(stepBody(3).includes('49% more in South Korea, 34% more in Japan, and 4% more in Taiwan'));

	// Step 4: Japan.
	const japan = [at('Japan', 2004), at('Japan', 2024)];
	assert.deepEqual(japan.map((row) => row.local_price), [262, 465]);
	assert.equal(percent(japan[0].local_price, japan[1].local_price), 77);
	assert.deepEqual(japan.map((row) => money(row.usd)), ['$2.32', '$3.12']);
	assert.ok(stepBody(4).includes('¥262 in 2004 and ¥465 in 2024, 77% more, or $3.12 instead of $2.32'));
	assert.ok(stepBody(4).includes('from 17th to 29th'));

	// Annotations.
	assert.deepEqual(ANNOTATIONS.rising.lines, ['Uruguay +36 places', 'Poland +15 places']);
	assert.deepEqual(ANNOTATIONS.falling.lines.slice(0, 3), ['South Korea −17', 'Taiwan −18', 'Japan −12']);
	assert.equal(ANNOTATIONS.rising.compact.text, 'Rising: Uruguay +36, Poland +15');
	assert.equal(ANNOTATIONS.falling.compact.text, 'Falling in rank, but pricier in US$');
	assert.equal(ANNOTATIONS['japan-start'].compact.text, ANNOTATIONS['japan-start'].lines[0]);
	assert.equal(ANNOTATIONS['japan-end'].compact.text, ANNOTATIONS['japan-end'].lines[0]);
	assert.deepEqual(ANNOTATIONS['japan-start'].lines, ['2004: $2.32 · ¥262']);
	assert.deepEqual(ANNOTATIONS['japan-end'].lines, ['2024: $3.12 · ¥465']);

	// Takeaway 01 and the explore intro.
	const leader = rows.filter((row) => row.date === 2024).sort((a, b) => b.usd - a.usd)[0];
	assert.equal(leader.name, 'Switzerland');
	assert.equal(money(leader.usd), '$8.12');
	assert.ok(PRICE_TAKEAWAY.includes('Switzerland had the most expensive Big Mac at $8.12'));
	assert.ok(PRICE_TAKEAWAY.includes('Uruguay climbed 36 places from last to second'));
	const drops = Object.keys(fallers).map((name) => -rise(name));
	assert.equal(`${Math.min(...drops)}–${Math.max(...drops)}`, '12–18');
	assert.ok(PRICE_TAKEAWAY.includes('fell 12–18 places'));
	assert.ok(EXPLORE_INTRO.startsWith('Explore all 38 places.'));
});

// Rendered page: `npm test` builds the static site before running the tests.
function visibleText(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
		.replace(/<[^>]+>/g, '')
		.replace(/&#39;|&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ');
}

test('the price story renders its steps, skip link, live region, explore chart, and copy', () => {
	const page = readFileSync(resolve(root, 'build/index.html'), 'utf8');
	const marker = page.indexOf('id="price-rankings"');
	assert.notEqual(marker, -1, 'Missing the price section');
	const section = page.slice(page.lastIndexOf('<section', marker), page.indexOf('</section>', marker));

	PRICE_STEPS.forEach((item) => {
		const match = section.match(
			new RegExp('<h3[^>]*id="price-step-' + item.step + '-heading"[^>]*>([\\s\\S]*?)</h3>')
		);
		assert.ok(match, 'Missing heading for step ' + item.step);
		assert.equal(visibleText(match[1]).trim(), item.heading);
		assert.ok(section.includes('id="price-step-' + item.step + '"'), 'Missing step ' + item.step);
		assert.ok(visibleText(section).includes(item.body), 'Missing body for step ' + item.step);
	});

	const skip = section.indexOf('href="#price-explore"');
	assert.notEqual(skip, -1, 'Missing the skip link');
	assert.ok(visibleText(section).includes('Skip to explore the chart'));
	assert.ok(skip < section.indexOf('id="price-step-1"'), 'The skip link comes before the story steps');
	assert.ok(section.includes('id="price-explore"'), 'The skip link target exists');
	assert.ok(visibleText(section).includes(EXPLORE_INTRO));

	assert.equal(section.match(/aria-live="polite"/g)?.length, 1, 'One polite live region announces steps');
	assert.equal(section.match(/data-chart-region=/g)?.length, 1, 'Exactly one chart region');

	// The guided chart has no tab stops; the explore chart below is the interactive one.
	const guided = section.slice(section.indexOf('class="guided-frame'), section.indexOf('id="price-explore"'));
	assert.ok(guided.includes('id="price-guided-title"'));
	assert.ok(!/tabindex="0"/.test(guided), 'The guided chart is not focusable');
	assert.ok(section.includes('PRICE RANKINGS · 2004–2024'));

	assert.match(page, /class="year-tag[^"]*">2004–2024</, 'The hero chip shows the shared window');
	assert.ok(visibleText(page).includes(PRICE_TAKEAWAY), 'Takeaway 01 carries the 2004 → 2024 figures');
});
