<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { base } from '$app/paths';
	import * as d3 from 'd3';
	import BumpChart from './BumpChart.svelte';
	import AffordabilityMap from './AffordabilityMap.svelte';
	import InflationComparison from './InflationComparison.svelte';
	import { HIGHLIGHT_COLORS } from '$lib/priceStory';
	import {
		EXPLORE_START, EXPLORE_END, MAX_SELECTIONS, comparisons, coverage, exclusions,
		retainSelection, toggleSelection, type ExplorationRow, type CpiRow,
		type CountrySelection, type LinkedChartState, type ComparisonRow
	} from '$lib/exploration';

	let rows = $state<ExplorationRow[]>([]);
	let cpi = $state<CpiRow[]>([]);
	let loading = $state(true);
	let error = $state('');
	let startYear = $state(EXPLORE_START);
	let endYear = $state(EXPLORE_END);
	let region = $state('All');
	let selections = $state<CountrySelection[]>([]);
	let activeCountry = $state<string | null>(null);
	let hoveredCountry = $state<string | null>(null);
	let cameraVersion = $state(0);
	let resetVersion = $state(0);
	let search = $state('');
	let notice = $state('');
	let tableOpen = $state(false);
	let sortKey = $state<keyof ComparisonRow>('realChange');
	let descending = $state(true);

	onMount(async () => {
		const initialExploreLink = window.location.hash === '#explore';
		try {
			const [clean, merged] = await Promise.all([
				d3.csv(base + '/data/bigmac_clean.csv', d3.autoType),
				d3.csv(base + '/data/bigmac_cpi_merged.csv', d3.autoType)
			]);
			rows = (clean as unknown as ExplorationRow[]).map((row) => ({
				...row, iso_numeric: row.iso_numeric == null || row.iso_numeric === '' ? '' : String(row.iso_numeric).padStart(3, '0')
			}));
			cpi = merged as unknown as CpiRow[];
		} catch {
			error = 'Could not load the comparison data. Reload the page to try again.';
		} finally {
			loading = false;
			await tick();
			// Async story charts above us grow after the browser's initial fragment jump.
			// Correct that initial deep link once the shared data and chart DOM are ready.
			if (initialExploreLink && window.location.hash === '#explore') {
				requestAnimationFrame(() => document.getElementById('explore')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
			}
		}
	});

	let worldEligible = $derived(coverage(rows, cpi, startYear, endYear));
	let eligibleCountries = $derived(coverage(rows, cpi, startYear, endYear, region));
	let omitted = $derived(exclusions(rows, cpi, startYear, endYear, region));
	let regions = $derived(['All', ...[...new Set(rows.map((row) => row.region))].sort()]);
	const years = Array.from({ length: EXPLORE_END - EXPLORE_START + 1 }, (_, i) => EXPLORE_START + i);
	let startOptions = $derived(years.filter((year) => year < endYear && coverage(rows, cpi, year, endYear, region).length > 0));
	let endOptions = $derived(years.filter((year) => year > startYear && coverage(rows, cpi, startYear, year, region).length > 0));
	let matchingCountries = $derived(eligibleCountries.filter((country) => country.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
	let linked = $derived<LinkedChartState>({
		startYear, endYear, region, eligibleCountries, comparableCountries: worldEligible, selections, activeCountry, hoveredCountry, cameraVersion, resetVersion
	});
	let tableRows = $derived.by(() => comparisons(rows, cpi, startYear, endYear, region).sort((a, b) => {
		const first = a[sortKey], last = b[sortKey];
		const order = typeof first === 'string' && typeof last === 'string' ? first.localeCompare(last) : Number(first) - Number(last);
		return (descending ? -order : order) || a.country.localeCompare(b.country);
	}));

	function removeUnavailable(nextRegion: string, nextStart = startYear, nextEnd = endYear) {
		const result = retainSelection(selections, coverage(rows, cpi, nextStart, nextEnd, nextRegion), activeCountry);
		selections = result.selections;
		activeCountry = result.activeCountry;
		hoveredCountry = null;
		notice = result.removed.length ? `Selection cleared for ${result.removed.join(', ')}: unavailable in this region or year window.` : '';
	}
	function changeYears(start: number, end: number) {
		if (!coverage(rows, cpi, start, end, region).length) return;
		removeUnavailable(region, start, end);
		startYear = start;
		endYear = end;
	}
	function changeRegion(next: string) {
		if (!coverage(rows, cpi, startYear, endYear, next).length) return;
		removeUnavailable(next);
		region = next;
		cameraVersion++;
	}
	function selectCountry(country: string) {
		if (!worldEligible.includes(country)) {
			notice = `${country} cannot be compared across all three charts for ${startYear}–${endYear}. See data coverage below.`;
			return;
		}
		if (!eligibleCountries.includes(country)) {
			const nextRegion = rows.find((row) => row.name === country)?.region;
			if (nextRegion) changeRegion(nextRegion);
		} else notice = '';
		const result = toggleSelection(selections, country, activeCountry);
		if (result.limitReached) {
			notice = `You can compare up to ${MAX_SELECTIONS} countries. Remove a selection to add ${country}.`;
			return;
		}
		selections = result.selections;
		activeCountry = result.activeCountry;
		cameraVersion++;
	}
	function hoverCountry(country: string | null) {
		hoveredCountry = country && worldEligible.includes(country) ? country : null;
	}
	function clearSelection() {
		selections = [];
		activeCountry = null;
		hoveredCountry = null;
		notice = '';
		cameraVersion++;
	}
	function resetAll() {
		startYear = EXPLORE_START;
		endYear = EXPLORE_END;
		region = 'All';
		search = '';
		tableOpen = false;
		sortKey = 'realChange';
		descending = true;
		clearSelection();
		resetVersion++;
	}
	function focusCountry(country: string) {
		if (!selections.some((selection) => selection.country === country)) return;
		activeCountry = country;
		cameraVersion++;
	}
	function sortBy(key: keyof ComparisonRow) {
		descending = sortKey === key ? !descending : !['country', 'region', 'rankEnd'].includes(key);
		sortKey = key;
	}
	function selectionColor(country: string) {
		const selection = selections.find((item) => item.country === country);
		return selection ? HIGHLIGHT_COLORS[selection.slot] : 'transparent';
	}
	const percent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
	const columns: { key: keyof ComparisonRow; label: string }[] = [
		{ key: 'country', label: 'Country' }, { key: 'region', label: 'Region' },
		{ key: 'rankEnd', label: 'Price rank' }, { key: 'usdEnd', label: 'US$ price' },
		{ key: 'affordabilityEnd', label: 'Big Macs / day' }, { key: 'affordabilityChange', label: 'Affordability change' },
		{ key: 'bigMacChange', label: 'Local price change' }, { key: 'cpiChange', label: 'CPI change' }, { key: 'realChange', label: 'Real price change' }
	];
</script>

<div class="combined-exploration">
	{#if loading}
		<p role="status">Loading all three comparisons…</p>
	{:else if error}
		<p role="alert">{error}</p>
	{:else}
		<div class="shared-controls" role="group" aria-label="Shared chart controls">
			<div class="control">
				<label for="explore-start">Start year</label>
				<select id="explore-start" value={startYear} onchange={(event) => changeYears(Number(event.currentTarget.value), endYear)}>
					{#each years as year}<option value={year} disabled={!startOptions.includes(year)}>{year}</option>{/each}
				</select>
			</div>
			<div class="control">
				<label for="explore-end">End year</label>
				<select id="explore-end" value={endYear} onchange={(event) => changeYears(startYear, Number(event.currentTarget.value))}>
					{#each years as year}<option value={year} disabled={!endOptions.includes(year)}>{year}</option>{/each}
				</select>
			</div>
			<div class="control region-control">
				<label for="explore-region">Region</label>
				<select id="explore-region" value={region} onchange={(event) => changeRegion(event.currentTarget.value)}>
					{#each regions as item}<option value={item} disabled={!coverage(rows, cpi, startYear, endYear, item).length}>{item}</option>{/each}
				</select>
			</div>
			<div class="control country-picker">
				<label for="explore-search">Find a country</label>
				<input id="explore-search" type="search" bind:value={search} placeholder="Search countries" />
			</div>
			<div class="control">
				<label for="explore-country">Select countries</label>
				<select id="explore-country" value="" onchange={(event) => { selectCountry(event.currentTarget.value); event.currentTarget.value = ''; }}>
					<option value="" disabled>{matchingCountries.length ? 'Choose a country' : 'No matching countries'}</option>
					{#each matchingCountries as country}<option value={country} disabled={selections.length >= MAX_SELECTIONS && !selections.some((s) => s.country === country)}>{selections.some((s) => s.country === country) ? '✓ ' : ''}{country}</option>{/each}
				</select>
			</div>
			<div class="control">
				<label for="explore-active">Country in focus</label>
				<select id="explore-active" value={activeCountry ?? ''} disabled={!selections.length} onchange={(event) => focusCountry(event.currentTarget.value)}>
					{#if !selections.length}<option value="">Select a country first</option>{/if}
					{#each selections as selection}<option value={selection.country}>{selection.country}</option>{/each}
				</select>
			</div>
			<div class="control-actions">
				<button type="button" onclick={clearSelection} disabled={!selections.length}>Clear selection</button>
				<button type="button" onclick={resetAll}>Reset all</button>
			</div>
		</div>
		<div class="selection-summary">
			<p>{selections.length} / {MAX_SELECTIONS} selected · {eligibleCountries.length} comparable countries · {startYear}–{endYear}</p>
			<div class="selection-chips" aria-label="Selected countries">
				{#each selections as selection}
					<button type="button" class:active={activeCountry === selection.country} style:--selection-color={selectionColor(selection.country)} onclick={() => selectCountry(selection.country)} aria-label={`Remove ${selection.country} from selection`}>
						<span class="selection-dot" aria-hidden="true"></span>{selection.country}<span aria-hidden="true">×</span>
					</button>
				{/each}
			</div>
			<p class="selection-notice" role="status" aria-live="polite">{notice}</p>
		</div>
		<p class="explore-help">Click a country in any chart or the table to highlight it everywhere. The map and inflation detail follow the country in focus. Hover to compare without changing your selections.</p>
		<div class="linked-charts">
			<BumpChart {linked} dataRows={rows} onCountryToggle={selectCountry} onCountryHover={hoverCountry} />
			<AffordabilityMap {linked} dataRows={rows} onCountryToggle={selectCountry} onCountryHover={hoverCountry} />
			<InflationComparison {linked} dataRows={rows} cpiRows={cpi} onCountryToggle={selectCountry} onCountryHover={hoverCountry} />
		</div>
		<details class="coverage-note">
			<summary>Data coverage: {eligibleCountries.length} comparable countries{omitted.length ? `; ${omitted.length} excluded` : ''}</summary>
			<p>The price chart, inflation chart, and table compare countries with valid price, affordability, and CPI data in every year of this window. Price ranks count all available countries in the selected region. The map retains other available affordability values.</p>
			{#if omitted.length}<ul>{#each omitted as item}<li><strong>{item.country}:</strong> {item.reason}.</li>{/each}</ul>{/if}
		</details>
		<details class="combined-table" bind:open={tableOpen}>
			<summary>Compare all three measures in one table</summary>
			<p>Endpoint columns show {startYear} → {endYear}. Sort endpoint columns by the {endYear} value. Rank 1 is most expensive; GDP per capita is an average, not a wage.</p>
			<!-- A focusable overflow container lets keyboard readers scroll horizontally. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="table-scroll" tabindex="0" role="region" aria-label="Scrollable combined comparison table">
				<table>
					<caption>{region === 'All' ? 'All regions' : region} · {startYear}–{endYear} · {eligibleCountries.length} comparable countries</caption>
					<thead><tr>{#each columns as column}<th scope="col" aria-sort={sortKey === column.key ? descending ? 'descending' : 'ascending' : 'none'}><button type="button" onclick={() => sortBy(column.key)}>{column.label}{sortKey === column.key ? descending ? ' ↓' : ' ↑' : ''}</button></th>{/each}</tr></thead>
					<tbody>
						{#each tableRows as row (row.country)}
							<tr class:selected={selections.some((s) => s.country === row.country)} class:hovered={hoveredCountry === row.country} style:--selection-color={selectionColor(row.country)} onpointerenter={() => hoverCountry(row.country)} onpointerleave={() => hoverCountry(null)}>
								<th scope="row"><button type="button" aria-pressed={selections.some((s) => s.country === row.country)} onclick={() => selectCountry(row.country)} onfocus={() => hoverCountry(row.country)} onblur={() => hoverCountry(null)}>{row.country}</button></th>
								<td>{row.region}</td><td>{row.rankStart} / {row.rankTotalStart} → {row.rankEnd} / {row.rankTotalEnd}</td>
								<td>${row.usdStart.toFixed(2)} → ${row.usdEnd.toFixed(2)}</td>
								<td>{row.affordabilityStart.toFixed(1)} → {row.affordabilityEnd.toFixed(1)}</td>
								<td>{percent(row.affordabilityChange)}</td><td>{percent(row.bigMacChange)}</td><td>{percent(row.cpiChange)}</td><td>{percent(row.realChange)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>
	{/if}
</div>

<style>
	.combined-exploration { min-width: 0; color: var(--ink); }
	.shared-controls { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; padding: 1.25rem; border: 1px solid var(--control-border); border-radius: 14px; background: var(--surface); }
	.control { display: grid; align-content: start; gap: .4rem; min-width: 0; }
	label { font-size: .8rem; font-weight: 750; }
	select, input { width: 100%; min-width: 0; box-sizing: border-box; padding: .65rem .7rem; font: inherit; font-size: .85rem; color: var(--ink); border: 1px solid var(--control-border); border-radius: 7px; background: #fffdf8; }
	button { font: inherit; cursor: pointer; color: inherit; }
	button:disabled, select:disabled { cursor: default; opacity: .6; }
	.control-actions { grid-column: 1 / -1; display: flex; gap: .7rem; flex-wrap: wrap; }
	.control-actions button, .selection-chips button { border: 1px solid var(--control-border); padding: .5rem .8rem; border-radius: 7px; background: #fffdf8; font-size: .8rem; }
	.control-actions button:last-child { background: var(--tomato-contrast); color: white; border-color: var(--tomato-contrast); }
	.selection-summary { margin-block: 1rem; font-size: .85rem; }
	.selection-summary p { margin-block: .4rem; }
	.selection-chips { display: flex; flex-wrap: wrap; gap: .5rem; }
	.selection-chips button { display: flex; align-items: center; gap: .45rem; }
	.selection-chips .active { border-color: var(--ink); }
	.selection-dot { width: .6rem; height: .6rem; border-radius: 50%; background: var(--selection-color); }
	.selection-notice { min-height: 1.5em; color: #8a3029; }
	.explore-help { max-width: 65rem; line-height: 1.6; font-size: .9rem; }
	.linked-charts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 1rem; }
	.coverage-note, .combined-table { margin-top: 1.5rem; padding: 1rem 1.25rem; border: 1px solid var(--control-border); border-radius: 12px; background: #fffdf8; font-size: .85rem; }
	summary { cursor: pointer; font-weight: 750; }
	.coverage-note p, .combined-table p { line-height: 1.6; }
	.coverage-note li { margin-block: .5rem; }
	.table-scroll { overflow: auto; max-height: 36rem; }
	table { width: 100%; border-collapse: collapse; white-space: nowrap; font-size: .78rem; }
	caption { text-align: left; padding-block: .8rem; }
	th, td { text-align: left; padding: .65rem .7rem; border-bottom: 1px solid #e6dcc6; }
	thead { position: sticky; top: 0; background: #f6f1e5; }
	th button { border: 0; background: transparent; padding: .3rem 0; font-weight: 700; }
	tr.selected { background: #f3efe3; }
	tr.selected th { box-shadow: inset 4px 0 var(--selection-color); }
	tr.hovered { background: #ffedbf; }
	button:focus-visible, select:focus-visible, input:focus-visible, summary:focus-visible, .table-scroll:focus-visible { outline: 3px solid var(--tomato-contrast); outline-offset: 3px; }
	@media (min-width: 1500px) { .shared-controls { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
	@media (max-width: 1199px) { .linked-charts { grid-template-columns: minmax(0, 1fr); } }
	@media (max-width: 650px) { .shared-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: .9rem; gap: .8rem; } .country-picker, .region-control { grid-column: 1 / -1; } .coverage-note, .combined-table { padding: 1rem; } }
</style>
