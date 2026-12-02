<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { base } from '$app/paths';
	import * as d3 from 'd3';
	import BumpChart from './BumpChart.svelte';
	import AffordabilityMap from './AffordabilityMap.svelte';
	import InflationComparison from './InflationComparison.svelte';
	import { HIGHLIGHT_COLORS } from '$lib/priceStory';
	import {
		EXPLORE_START, EXPLORE_END, comparisons, coverage, exclusions,
		retainSelection, toggleSelection, type ExplorationRow, type CpiRow,
		type LinkedChartState, type ComparisonRow
	} from '$lib/exploration';

	let rows = $state<ExplorationRow[]>([]);
	let cpi = $state<CpiRow[]>([]);
	let loading = $state(true);
	let error = $state('');
	let startYear = $state(EXPLORE_START);
	let endYear = $state(EXPLORE_END);
	let region = $state('All');
	let selectedCountry = $state<string | null>(null);
	let chartGrid = $state<HTMLDivElement>();
	let panelHeight = $state(510);
	let hoveredCountry = $state<string | null>(null);
	let cameraVersion = $state(0);
	let resetVersion = $state(0);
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

	// Budget the panels against the section's anchor position, not the current
	// scroll position: scrolling the narrative must never resize its charts.
	$effect(() => {
		if (!chartGrid) return;
		const grid = chartGrid;
		const section = grid.closest('section');
		if (!section) return;
		const measure = () => {
			const style = getComputedStyle(document.documentElement);
			const anchorTop = parseFloat(style.scrollPaddingTop) + (parseFloat(getComputedStyle(section).scrollMarginTop) || 0);
			const overhead = grid.getBoundingClientRect().top - section.getBoundingClientRect().top;
			// Stacked layouts can scroll; keep their charts readable on short screens.
			panelHeight = window.innerWidth < 1200 ? 540 : Math.max(380, Math.floor(window.innerHeight - anchorTop - overhead - 8));
		};
		const observer = new ResizeObserver(measure);
		for (const element of section.querySelectorAll('.explore-intro, .shared-controls, .selection-summary, .explore-help')) observer.observe(element);
		window.addEventListener('resize', measure);
		measure();
		return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
	});

	let worldEligible = $derived(coverage(rows, cpi, startYear, endYear));
	let eligibleCountries = $derived(coverage(rows, cpi, startYear, endYear, region));
	let omitted = $derived(exclusions(rows, cpi, startYear, endYear, region));
	let regions = $derived(['All', ...[...new Set(rows.map((row) => row.region))].sort()]);
	const years = Array.from({ length: EXPLORE_END - EXPLORE_START + 1 }, (_, i) => EXPLORE_START + i);
	let startOptions = $derived(years.filter((year) => year < endYear && coverage(rows, cpi, year, endYear, region).length > 0));
	let endOptions = $derived(years.filter((year) => year > startYear && coverage(rows, cpi, startYear, year, region).length > 0));
	let linked = $derived<LinkedChartState>({
		startYear, endYear, region, eligibleCountries, comparableCountries: worldEligible, selectedCountry, hoveredCountry, cameraVersion, resetVersion
	});
	let tableRows = $derived.by(() => comparisons(rows, cpi, startYear, endYear, region).sort((a, b) => {
		const first = a[sortKey], last = b[sortKey];
		const order = typeof first === 'string' && typeof last === 'string' ? first.localeCompare(last) : Number(first) - Number(last);
		return (descending ? -order : order) || a.country.localeCompare(b.country);
	}));

	function removeUnavailable(nextRegion: string, nextStart = startYear, nextEnd = endYear) {
		const result = retainSelection(selectedCountry, coverage(rows, cpi, nextStart, nextEnd, nextRegion));
		selectedCountry = result.selectedCountry;
		hoveredCountry = null;
		notice = result.removed ? `Selection cleared for ${result.removed}: unavailable in this region or year window.` : '';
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
		selectedCountry = toggleSelection(selectedCountry, country);
		hoveredCountry = null;
		cameraVersion++;
	}
	function hoverCountry(country: string | null) {
		hoveredCountry = country && worldEligible.includes(country) ? country : null;
	}
	function clearSelection() {
		selectedCountry = null;
		hoveredCountry = null;
		notice = '';
		cameraVersion++;
	}
	function resetAll() {
		startYear = EXPLORE_START;
		endYear = EXPLORE_END;
		region = 'All';
		tableOpen = false;
		sortKey = 'realChange';
		descending = true;
		clearSelection();
		resetVersion++;
	}
	function sortBy(key: keyof ComparisonRow) {
		descending = sortKey === key ? !descending : !['country', 'region', 'rankEnd'].includes(key);
		sortKey = key;
	}
	function selectionColor(country: string) {
		return selectedCountry === country ? HIGHLIGHT_COLORS[0] : 'transparent';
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
			<div class="control-actions">
				<button type="button" onclick={resetAll}>Reset all</button>
			</div>
		</div>
		<div class="selection-summary" data-selected-country={selectedCountry ?? ''}>
			<p><strong>{selectedCountry ?? 'Click a country to begin'}</strong><span> · {eligibleCountries.length} comparable countries · {startYear}–{endYear}</span></p>
			<p class="selection-notice" role="status" aria-live="polite">{notice}</p>
		</div>
		<p class="explore-help">Click a country to link all three charts; click it again to clear. Hover to compare. The bars scroll within their panel.</p>
		<div class="linked-charts" bind:this={chartGrid} style:--linked-panel-height="{panelHeight}px">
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
							<tr class:selected={selectedCountry === row.country} class:hovered={hoveredCountry === row.country} style:--selection-color={selectionColor(row.country)} onpointerenter={() => hoverCountry(row.country)} onpointerleave={() => hoverCountry(null)}>
								<th scope="row"><button type="button" aria-pressed={selectedCountry === row.country} onclick={() => selectCountry(row.country)} onfocus={() => hoverCountry(row.country)} onblur={() => hoverCountry(null)}>{row.country}</button></th>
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
	.shared-controls { display: grid; grid-template-columns: minmax(100px, .7fr) minmax(100px, .7fr) minmax(180px, 1.4fr) auto; gap: .75rem; align-items: end; padding: .5rem .8rem; border: 1px solid var(--control-border); border-radius: 10px; background: var(--surface); }
	.control { display: flex; align-items: center; gap: .4rem; min-width: 0; }
	label { white-space: nowrap; font-size: .72rem; font-weight: 750; }
	select { width: 100%; min-width: 0; box-sizing: border-box; padding: .4rem .6rem; font: inherit; font-size: .8rem; color: var(--ink); border: 1px solid var(--control-border); border-radius: 6px; background: #fffdf8; }
	button { font: inherit; cursor: pointer; color: inherit; }
	button:disabled, select:disabled { cursor: default; opacity: .6; }
	.control-actions { display: flex; }
	.control-actions button { border: 1px solid var(--tomato-contrast); padding: .45rem .8rem; border-radius: 6px; background: var(--tomato-contrast); color: white; font-size: .8rem; }
	.selection-summary { margin-block: .35rem; display: flex; justify-content: space-between; gap: .7rem; font-size: .72rem; }
	.selection-summary p { margin: 0; }
	.selection-summary span { color: var(--muted); }
	.selection-notice { color: #8a3029; }
	.explore-help { margin: .3rem 0 .5rem; line-height: 1.4; font-size: .72rem; }
	.linked-charts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: stretch; gap: .8rem; }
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
	button:focus-visible, select:focus-visible, summary:focus-visible, .table-scroll:focus-visible { outline: 3px solid var(--tomato-contrast); outline-offset: 3px; }
	@media (max-width: 1199px) { .linked-charts { grid-template-columns: minmax(0, 1fr); } }
	@media (max-width: 650px) { .shared-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: .7rem; gap: .6rem; } .control { display: grid; gap: .2rem; } .region-control { grid-column: 1 / -1; } .selection-summary { display: block; } .coverage-note, .combined-table { padding: 1rem; } }
</style>
