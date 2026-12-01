// @ts-nocheck
// Pure contracts plus checked-in data: no browser dependency is required in CI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { csvParse, autoType } from 'd3';

const source = readFileSync('src/lib/exploration.ts', 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { coverage, exclusions, comparisons, validWindow, toggleSelection, retainSelection } = await import('data:text/javascript,' + encodeURIComponent(outputText));
const rows = csvParse(readFileSync('bigmac_clean.csv', 'utf8'), autoType);
const cpi = csvParse(readFileSync('bigmac_cpi_merged.csv', 'utf8'), autoType);

test('the default shared comparison has exactly 34 countries and explains all exclusions', () => {
	const common = coverage(rows, cpi, 2004, 2024);
	assert.equal(common.length, 34);
	assert.deepEqual(exclusions(rows, cpi, 2004, 2024).map((item) => item.country), ['Argentina', 'Euro area', 'Russia', 'Taiwan']);
	assert.ok(exclusions(rows, cpi, 2004, 2024).find((item) => item.country === 'Russia').reason.includes('2023, 2024'));
	assert.equal(coverage(rows, cpi, 2004, 2022).length, 35);
});

test('README coverage and verification promises match the delivered comparison', () => {
	const readme = readFileSync('README.md', 'utf8').replace(/\s+/g, ' ');
	assert.ok(readme.includes('only 2004–2024'));
	assert.ok(readme.includes(`${coverage(rows, cpi, 2004, 2024).length} comparable countries`));
	assert.ok(readme.includes('node scripts/check_combined_browser.mjs'));
	assert.ok(readme.includes('node scripts/check_combined_review.mjs'));
});

test('every permitted window has complete common data, and regions partition that population', () => {
	for (let start = 2004; start < 2024; start++) {
		for (let end = start + 1; end <= 2024; end++) {
			const common = coverage(rows, cpi, start, end);
			assert.ok(common.length >= 34);
			const partition = ['Americas', 'Asia-Pacific', 'Europe', 'Middle East & Africa'].flatMap((region) => coverage(rows, cpi, start, end, region));
			assert.deepEqual(partition.sort(), [...common].sort());
		}
	}
});

test('year bounds and ordering reject invalid windows', () => {
	for (const [start, end] of [[2000, 2024], [2004, 2025], [2024, 2004], [2004, 2004], [2004.5, 2024], [NaN, 2024]]) {
		assert.equal(validWindow(start, end), false);
		assert.deepEqual(coverage(rows, cpi, start, end), []);
	}
	assert.equal(validWindow(2004, 2024), true);
});

test('missing interior observations or invalid metric values exclude a country', () => {
	const withoutInterior = rows.filter((row) => !(row.name === 'Canada' && row.date === 2010));
	assert.ok(!coverage(withoutInterior, cpi, 2004, 2024).includes('Canada'));
	assert.match(exclusions(withoutInterior, cpi, 2004, 2024).find((item) => item.country === 'Canada').reason, /2010/);
	for (const key of ['local_price', 'GDP_local', 'dollar_ex']) {
		for (const value of [0, -1, NaN]) {
			const invalid = rows.map((row) => row.name === 'Canada' && row.date === 2010 ? { ...row, [key]: value } : row);
			assert.ok(!coverage(invalid, cpi, 2004, 2024).includes('Canada'));
		}
	}
	const badCpi = cpi.map((row) => row.country === 'Canada' && row.year === 2010 ? { ...row, cpi_index: 0 } : row);
	assert.ok(!coverage(rows, badCpi, 2004, 2024).includes('Canada'));
});

test('comparison metrics match narrative findings and retain full rank populations', () => {
	const results = comparisons(rows, cpi, 2004, 2024);
	const us = results.find((row) => row.country === 'United States');
	const uruguay = results.find((row) => row.country === 'Uruguay');
	const indonesia = results.find((row) => row.country === 'Indonesia');
	const china = results.find((row) => row.country === 'China');
	assert.equal(us.realChange.toFixed(1), '38.7');
	assert.equal(uruguay.realChange.toFixed(1), '117.8');
	assert.equal(indonesia.realChange.toFixed(1), '-12.8');
	assert.equal(china.affordabilityStart.toFixed(1), '2.8');
	assert.equal(china.affordabilityEnd.toFixed(1), '10.0');
	assert.equal(us.rankTotalStart, 38);
	assert.equal(us.rankTotalEnd, 37);
	assert.ok(results.every((row) => row.rankStart > 0 && row.rankEnd > 0));
	for (const row of comparisons(rows, cpi, 2004, 2024, 'Asia-Pacific')) assert.equal(row.region, 'Asia-Pacific');
});

test('price rank ties keep CSV ordering, and excluded countries still count toward rank', () => {
	const clean = [2004, 2005].flatMap((date) => ['B', 'A', 'Excluded'].map((name) => ({ name, region: 'Europe', date, local_price: name === 'Excluded' ? 20 : 10, dollar_ex: 1, GDP_local: 36500 })));
	const merged = clean.filter((row) => row.name !== 'Excluded').map((row) => ({ country: row.name, region: row.region, year: row.date, local_price: row.local_price, cpi_index: 100 }));
	const result = comparisons(clean, merged, 2004, 2005);
	assert.equal(result.find((row) => row.country === 'B').rankEnd, 2);
	assert.equal(result.find((row) => row.country === 'A').rankEnd, 3);
	assert.equal(result[0].rankTotalEnd, 3);
});

test('selection toggles share eight stable color slots and choose the latest remaining focus', () => {
	let selections = [], activeCountry = null;
	for (let i = 0; i < 8; i++) ({ selections, activeCountry } = toggleSelection(selections, `Country ${i}`, activeCountry));
	assert.deepEqual(selections.map((item) => item.slot), [0, 1, 2, 3, 4, 5, 6, 7]);
	assert.equal(toggleSelection(selections, 'Ninth', activeCountry).limitReached, true);
	const removed = toggleSelection(selections, 'Country 7', activeCountry);
	assert.equal(removed.activeCountry, 'Country 6');
	const refilled = toggleSelection(removed.selections, 'Replacement', removed.activeCountry);
	assert.equal(refilled.selections.at(-1).slot, 7);
	assert.equal(refilled.activeCountry, 'Replacement');
	assert.equal(selections.length, 8, 'toggles do not mutate the previous selection');
});

test('region and year reconciliation remove unsupported selections with explicit names', () => {
	const picks = [{ country: 'Russia', slot: 0 }, { country: 'Japan', slot: 4 }];
	const later = retainSelection(picks, coverage(rows, cpi, 2004, 2024), 'Russia');
	assert.deepEqual(later.removed, ['Russia']);
	assert.equal(later.activeCountry, 'Japan');
	assert.equal(later.selections[0].slot, 4);
	const region = retainSelection(later.selections, coverage(rows, cpi, 2004, 2024, 'Americas'), 'Japan');
	assert.deepEqual(region.removed, ['Japan']);
	assert.equal(region.activeCountry, null);
});
