<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { base } from '$app/paths';
	import * as d3 from 'd3';
	import type { CpiRow, ExplorationRow, LinkedChartState } from '$lib/exploration';
	import { HIGHLIGHT_COLORS } from '$lib/priceStory';

	type Props = {
		linked?: LinkedChartState;
		cpiRows?: CpiRow[];
		dataRows?: ExplorationRow[];
		onCountryToggle?: (country: string) => void;
		onCountryHover?: (country: string | null) => void;
	};
	let { linked, cpiRows = [], dataRows = [], onCountryToggle, onCountryHover }: Props = $props();
	const instanceId = $props.id();

	type MergedCsvRow = {
		country: string;
		iso_a3: string;
		region: string;
		year: number;
		local_price: number;
		currency_code: string;
		cpi_index: number;
	};

	type BigMacCsvRow = {
		name: string;
		iso_a3: string;
		region: string;
		local_price: number;
		date: number;
	};

	type Entry = {
		country: string;
		region: string;
		year: number;
		price: number;
		cpi: number;
	};

	type PriceEntry = {
		country: string;
		region: string;
		year: number;
	};

	type Result = {
		country: string;
		bigMacChange: number;
		inflationChange: number;
		realChange: number;
	};

	type TrendPoint = {
		year: number;
		bigMac: number;
		cpi: number;
	};

	type OmissionGroup = {
		countries: string[];
		reason: string;
	};

	let ownData = $state<Entry[]>([]);
	let ownPrices = $state<PriceEntry[]>([]);
	let ownLoading = $state(true);
	let error = $state('');

	let ownStartYear = $state(2004);
	let ownEndYear = $state(2024);
	let ownRegion = $state('All');
	let selectedCountry = $state('');
	let startYear = $derived(linked?.startYear ?? ownStartYear);
	let endYear = $derived(linked?.endYear ?? ownEndYear);
	let region = $derived(linked?.region ?? ownRegion);
	let loading = $derived(linked ? false : ownLoading);
	let data = $derived<Entry[]>(linked
		? cpiRows.filter((row) => Number.isFinite(row.local_price) && row.local_price > 0 && Number.isFinite(row.cpi_index) && row.cpi_index > 0)
			.map((row) => ({ country: row.country, region: row.region, year: row.year, price: row.local_price, cpi: row.cpi_index }))
		: ownData);
	let prices = $derived<PriceEntry[]>(linked
		? dataRows.map((row) => ({ country: row.name, region: row.region, year: row.date }))
		: ownPrices);

	onMount(async () => {
		// The finale owns loading and errors; standalone charts retain their own request.
		if (linked) return;
		try {
			const [mergedRows, priceRows] = await Promise.all([
				d3.csv(base + '/data/bigmac_cpi_merged.csv', d3.autoType),
				d3.csv(base + '/data/bigmac_clean.csv', d3.autoType)
			]);

			ownData = (mergedRows as unknown as MergedCsvRow[])
				.filter(
					(row) =>
						row.country &&
						Number.isFinite(row.year) &&
						Number.isFinite(row.local_price) &&
						row.local_price > 0 &&
						Number.isFinite(row.cpi_index) &&
						row.cpi_index > 0
				)
				.map((row) => ({
					country: row.country,
					region: row.region,
					year: row.year,
					price: row.local_price,
					cpi: row.cpi_index
				}));

			ownPrices = (priceRows as unknown as BigMacCsvRow[])
				.filter(
					(row) =>
						row.name &&
						Number.isFinite(row.date) &&
						Number.isFinite(row.local_price) &&
						row.local_price > 0
				)
				.map((row) => ({
					country: row.name,
					region: row.region,
					year: row.date
				}));
		} catch {
			error = 'Could not load the inflation data.';
		} finally {
			ownLoading = false;
		}
	});

	let years = $derived([...new Set(data.map((row) => row.year))].sort((a, b) => a - b));

	let regions = $derived([
		'All',
		...[...new Set(prices.map((row) => row.region))].sort((a, b) => a.localeCompare(b))
	]);

	let results = $derived.by(() => {
		const calculated = calculateResults(data, startYear, endYear, region);
		return linked ? calculated.filter((row) => linked.eligibleCountries.includes(row.country)) : calculated;
	});

	// Keep the existing symmetric scale and the 2% inset at each end of the track.
	const barPosition = (value: number, limit: number) => 50 + (value / limit) * 48;
	let hoveredBar = $state<string | null>(null);
	let focusedBar = $state<string | null>(null);
	let barTip = $derived(results.find((row) => row.country === (hoveredBar ?? focusedBar)));

	let maxRealChange = $derived(Math.max(1, ...results.map((row) => Math.abs(row.realChange))));

	let selected = $derived(
		linked
			? results.find((row) => row.country === linked.selectedCountry)
			: results.find((row) => row.country === selectedCountry) ?? results[0]
	);

	let selectedRows = $derived(
		data
			.filter(
				(row) =>
					row.country === selected?.country &&
					row.year >= startYear &&
					row.year <= endYear
			)
			.sort((a, b) => a.year - b.year)
	);

	let first = $derived(selectedRows.find((row) => row.year === startYear));

	let trend = $derived.by((): TrendPoint[] =>
		first
			? selectedRows.map((row) => ({
					year: row.year,
					bigMac: (row.price / first.price) * 100,
					cpi: (row.cpi / first.cpi) * 100
				}))
			: []
	);

	type TrendMetric = 'bigMac' | 'cpi';
	type TrendTip = {
		country: string;
		start: number;
		end: number;
		year: number;
		metric: TrendMetric;
		pinned: boolean;
	};
	let trendTip = $state<TrendTip | null>(null);
	let trendTipPoint = $derived(
		trendTip && trendTip.country === selected?.country && trendTip.start === startYear && trendTip.end === endYear
			? trend.find((point) => point.year === trendTip?.year)
			: undefined
	);
	// Reusing a year/point DOM node for another window must not resurrect an old tooltip.
	$effect(() => {
		const country = selected?.country;
		const start = startYear;
		const end = endYear;
		if (trendTip && (trendTip.country !== country || trendTip.start !== start || trendTip.end !== end)) trendTip = null;
	});

	function showTrendPoint(point: TrendPoint, metric: TrendMetric, pinned = false) {
		if (!selected || (trendTip?.pinned && !pinned)) return;
		trendTip = { country: selected.country, start: startYear, end: endYear, year: point.year, metric, pinned };
	}

	function toggleTrendPoint(point: TrendPoint, metric: TrendMetric) {
		if (trendTip?.pinned && trendTip.year === point.year && trendTip.metric === metric) trendTip = null;
		else showTrendPoint(point, metric, true);
	}

	function trendPointKey(event: KeyboardEvent, point: TrendPoint, metric: TrendMetric) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			trendTip = null;
		} else if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			toggleTrendPoint(point, metric);
		}
	}

	function leaveTrendPoint(event: PointerEvent) {
		if (!trendTip?.pinned && !(event.currentTarget as SVGCircleElement).matches(':focus')) trendTip = null;
	}

	function trendPointLabel(point: TrendPoint, metric: TrendMetric) {
		return `${selected?.country}, ${point.year}, ${metric === 'bigMac' ? 'Big Mac' : 'CPI'} index ${number(point[metric])}. Activate for both index values.`;
	}

	let highest = $derived(Math.max(110, ...trend.map((row) => Math.max(row.bigMac, row.cpi))));

	let lowest = $derived(Math.min(90, ...trend.map((row) => Math.min(row.bigMac, row.cpi))));

	let yearTicks = $derived.by(() => getYearTicks(startYear, endYear));

	let omittedGroups = $derived.by(() => getOmissionGroups(prices, data, startYear, endYear, region));

	function isSelected(country: string) {
		return linked ? linked.selectedCountry === country : selected?.country === country;
	}

	function selectionColor(country: string) {
		return linked?.selectedCountry === country ? HIGHLIGHT_COLORS[0] : 'transparent';
	}

	function toggleCountry(country: string) {
		if (linked) onCountryToggle?.(country);
		else selectedCountry = country;
	}

	function hoverCountry(country: string | null) {
		if (linked) onCountryHover?.(country);
	}

	function calculateResults(
		rows: Entry[],
		start: number,
		end: number,
		chosenRegion: string
	): Result[] {
		if (start >= end) return [];

		const countries = [...new Set(rows.map((row) => row.country))];
		const answer: Result[] = [];

		for (const country of countries) {
			const first = rows.find((row) => row.country === country && row.year === start);
			const last = rows.find((row) => row.country === country && row.year === end);

			if (!first || !last || (chosenRegion !== 'All' && first.region !== chosenRegion)) continue;

			const bigMacChange = (last.price / first.price - 1) * 100;
			const inflationChange = (last.cpi / first.cpi - 1) * 100;
			const realChange = ((last.price / first.price) / (last.cpi / first.cpi) - 1) * 100;

			answer.push({ country, bigMacChange, inflationChange, realChange });
		}

		return answer.sort((a, b) => b.realChange - a.realChange);
	}

	function getOmissionGroups(
		priceRows: PriceEntry[],
		mergedRows: Entry[],
		start: number,
		end: number,
		chosenRegion: string
	): OmissionGroup[] {
		if (start >= end) return [];

		const countryRegions = new Map<string, string>();
		for (const row of priceRows) {
			if (!countryRegions.has(row.country)) countryRegions.set(row.country, row.region);
		}

		const priceKeys = new Set(priceRows.map((row) => `${row.country}\u0000${row.year}`));
		const mergedKeys = new Set(mergedRows.map((row) => `${row.country}\u0000${row.year}`));
		const grouped = new Map<string, string[]>();

		for (const [country, countryRegion] of countryRegions) {
			if (chosenRegion !== 'All' && countryRegion !== chosenRegion) continue;

			const missingPriceYears: number[] = [];
			const missingCpiYears: number[] = [];

			for (const year of new Set([start, end])) {
				const key = `${country}\u0000${year}`;
				if (!priceKeys.has(key)) {
					missingPriceYears.push(year);
				} else if (!mergedKeys.has(key)) {
					missingCpiYears.push(year);
				}
			}

			const reasons = [
				missingPriceYears.length > 0
					? `no Big Mac price data for ${formatYears(missingPriceYears)}`
					: '',
				missingCpiYears.length > 0 ? `no CPI data for ${formatYears(missingCpiYears)}` : ''
			].filter(Boolean);

			if (reasons.length === 0) continue;

			const reason = reasons.join(' and ');
			const countries = grouped.get(reason) ?? [];
			countries.push(country);
			grouped.set(reason, countries);
		}

		return [...grouped.entries()]
			.map(([reason, countries]) => ({
				reason,
				countries: countries.sort((a, b) => a.localeCompare(b))
			}))
			.sort((a, b) => a.countries[0].localeCompare(b.countries[0]));
	}

	function formatYears(values: number[]) {
		if (values.length === 1) return String(values[0]);
		return `${values.slice(0, -1).join(', ')} and ${values[values.length - 1]}`;
	}

	function getYearTicks(start: number, end: number) {
		if (start >= end) return [start];

		const ticks = [start];
		for (let year = start + 5; year < end; year += 5) ticks.push(year);
		if (ticks.length > 1 && end - ticks[ticks.length - 1] < 3) ticks.pop();
		if (ticks[ticks.length - 1] !== end) ticks.push(end);
		return ticks;
	}

	let countryChart = $state<HTMLDivElement>();
	let trendStage = $state<HTMLDivElement>();
	let trendSize = $state({ width: 360, height: 150 });
	let plotLeft = $derived(linked ? 48 : 100);
	let plotRight = $derived(linked ? trendSize.width - 14 : 630);
	let plotTop = $derived(linked ? 12 : 35);
	let plotBottom = $derived(linked ? trendSize.height - 30 : 245);

	$effect(() => {
		if (!linked || !trendStage) return;
		const observer = new ResizeObserver(([entry]) => {
			trendSize = { width: Math.max(220, entry.contentRect.width), height: Math.max(100, entry.contentRect.height) };
		});
		observer.observe(trendStage);
		return () => observer.disconnect();
	});

	let linkedMode = $derived(!!linked);
	let listDimensions = $state({ width: 0, height: 0 });
	$effect(() => {
		if (!linkedMode || !countryChart) return;
		const observer = new ResizeObserver(([entry]) => {
			listDimensions = { width: entry.contentRect.width, height: entry.contentRect.height };
		});
		observer.observe(countryChart);
		return () => observer.disconnect();
	});

	let lastRevealKey = '';
	$effect(() => {
		if (!linked || !countryChart) return;
		const country = linked.selectedCountry;
		// Hover recreates the linked object and result array. Reveal only for actual
		// selection/window/region/reset or viewport changes, preserving manual browsing.
		const revealKey = JSON.stringify([country, startYear, endYear, region, linked.resetVersion, listDimensions.width, listDimensions.height, results.map((row) => row.country)]);
		if (revealKey === lastRevealKey) return;
		lastRevealKey = revealKey;
		const container = countryChart;
		// A selection from another chart reveals just its bar; the document stays put.
		void tick().then(() => untrack(() => {
			if (!container.isConnected || lastRevealKey !== revealKey) return;
			if (!country) {
				container.scrollTop = 0;
				return;
			}
			const row = [...container.querySelectorAll<HTMLElement>('[data-country]')].find((item) => item.dataset.country === country);
			if (!row) return;
			const box = container.getBoundingClientRect(), item = row.getBoundingClientRect();
			if (item.top < box.top) container.scrollTop += item.top - box.top;
			else if (item.bottom > box.bottom) container.scrollTop += item.bottom - box.bottom;
		}));
	});

	function x(year: number) {
		return plotLeft + ((year - startYear) / (endYear - startYear)) * (plotRight - plotLeft);
	}

	function y(value: number) {
		return plotBottom - ((value - lowest) / (highest - lowest)) * (plotBottom - plotTop);
	}

	function points(type: 'bigMac' | 'cpi') {
		return trend.map((row) => `${x(row.year)},${y(row[type])}`).join(' ');
	}

	function number(value: number) {
		return value.toFixed(1);
	}

	function signedPercent(value: number) {
		if (!Number.isFinite(value)) return 'Unavailable';
		const magnitude = number(Math.abs(value));
		return `${magnitude === '0.0' ? '' : value < 0 ? '−' : '+'}${magnitude}%`;
	}
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') {
	trendTip = null;
	hoveredBar = focusedBar = null;
} }} />

<div class="inflation-box" class:linked={!!linked} role="group" aria-labelledby={`${instanceId}-title`}>
	<h3 id={`${instanceId}-title`}>Did Big Macs outpace inflation?</h3>

	<p class="description">
		Real price change shows how much local Big Mac prices changed after accounting for general inflation (CPI).
	</p>

	{#if loading}
		<p>Loading data...</p>
	{:else if error}
		<p>{error}</p>
	{:else}
		{#if !linked}
		<div class="filters">
			<label>
				Start Year
				<select bind:value={ownStartYear}>
					{#each years as year}
						<option value={year}>{year}</option>
					{/each}
				</select>
			</label>

			<label>
				End Year
				<select bind:value={ownEndYear}>
					{#each years as year}
						<option value={year}>{year}</option>
					{/each}
				</select>
			</label>

			<label>
				Region
				<select bind:value={ownRegion}>
					{#each regions as item}
						<option value={item}>{item}</option>
					{/each}
				</select>
			</label>
		</div>
		{/if}

		{#if startYear >= endYear}
			<p>Please select an end year after the start year.</p>
		{:else if results.length === 0}
			<p>No matching country data is available for these years.</p>
		{:else}
			{#if !linked}
			<p class="instructions">
				Use the year and region filters to explore different time periods and countries.
			</p>
			{/if}

			<div class="legend">
				<span><i class="red"></i> Positive · Big Mac prices outpaced CPI</span>
				<span><i class="blue"></i> Negative · Big Mac prices lagged CPI</span>
			</div>

			<div class="bar-readout">
				{#if barTip}
					<div id={`${instanceId}-bar-tooltip`} role="tooltip">
						<strong>{barTip.country} · {startYear}–{endYear}</strong>
						<div class="bar-metrics">
							<span>Local Big Mac {signedPercent(barTip.bigMacChange)}</span>
							<span>CPI {signedPercent(barTip.inflationChange)}</span>
							<span>Real {signedPercent(barTip.realChange)}</span>
						</div>
					</div>
				{:else}
					Hover over or focus a bar for its values. Select a bar to compare its prices and CPI over time.
				{/if}
			</div>

			<p class="metric-axis-label">
				Real price change · Shown {signedPercent(results[results.length - 1].realChange)}
				to {signedPercent(results[0].realChange)}
			</p>
			<div class="chart-axis" aria-hidden="true">
				<div class="axis-row">
					<div class="axis-ticks">
						<span>{signedPercent(-maxRealChange)}</span>
						<span>0%</span>
						<span>{signedPercent(maxRealChange)}</span>
					</div>
				</div>
			</div>

			<div class="country-chart" bind:this={countryChart} aria-label="Country real price changes">
				{#each results as row (row.country)}
					<button
						class="country-row"
						class:active={selected?.country === row.country}
						class:picked={!!linked && isSelected(row.country)}
						class:cross-hover={linked?.hoveredCountry === row.country}
						data-country={row.country}
						style:--selection-color={selectionColor(row.country)}
						aria-pressed={isSelected(row.country)}
						onclick={() => toggleCountry(row.country)}
						aria-describedby={barTip?.country === row.country ? `${instanceId}-bar-tooltip` : undefined}
						onpointerenter={(event) => {
							if (event.pointerType !== 'touch') hoveredBar = row.country;
							hoverCountry(row.country);
						}}
						onpointerleave={() => {
							hoveredBar = null;
							hoverCountry(null);
						}}
						onfocus={() => {
							focusedBar = row.country;
							hoverCountry(row.country);
						}}
						onblur={() => {
							focusedBar = null;
							hoverCountry(null);
						}}
					>
						<span class="country-name">{row.country}</span>

						<span class="bar-space">
							<span class="zero"></span>
							<span
								class="bar"
								class:positive={row.realChange >= 0}
								class:negative={row.realChange < 0}
								style:left={barPosition(Math.min(0, row.realChange), maxRealChange) + '%'}
								style:width={Math.abs(barPosition(row.realChange, maxRealChange) - 50) + '%'}
							></span>
						</span>

						<span class="value">{signedPercent(row.realChange)}</span>
					</button>
				{/each}
			</div>

			{#if !linked}
			{#if omittedGroups.length > 0}
				<p class="note omissions">
					<strong>Not shown:</strong>
					{#each omittedGroups as group, index}
						{#if index > 0};&nbsp;{/if}{group.countries.join(', ')} ({group.reason})
					{/each}.
				</p>
			{:else}
				<p class="note omissions">No countries were left out for these years and region.</p>
			{/if}
			{/if}

			<p class="note bar-note">
				{#if linked}Click a bar to select; click it again to clear.{:else}
				Values show cumulative Big Mac price change after adjusting for cumulative CPI:
				((price end / price start) / (CPI end / CPI start) - 1) × 100.
				{/if}
			</p>

			{#if selected && trend.length > 0}
				<div class="details">
					<h3>{selected.country}: {linked ? 'Price and CPI trends' : 'A closer look'}</h3>

					<div class="numbers">
						<div>
							<small>Local Big Mac price change</small>
							<strong>{signedPercent(selected.bigMacChange)}</strong>
						</div>

						<div>
							<small>{linked ? 'General CPI' : 'General inflation'}</small>
							<strong>{signedPercent(selected.inflationChange)}</strong>
						</div>

						<div>
							<small>Real price change</small>
							<strong>{signedPercent(selected.realChange)}</strong>
						</div>
					</div>

					{#if !linked}<p class="finding">
						Between {startYear} and {endYear}, Big Mac prices in {selected.country}
						{#if selected.realChange > 0}
							rose {number(selected.realChange)}% after adjustment for general inflation.
						{:else if selected.realChange < 0}
							fell {number(Math.abs(selected.realChange))}% relative to general prices.
						{:else}
							kept pace with general prices.
						{/if}
					</p>{/if}

					<div class="legend">
						<span><i class="red"></i> Big Mac price index</span>
						<span><i class="blue"></i> CPI index</span>
					</div>

					<div class="trend-stage" bind:this={trendStage}>
					<svg
						viewBox={linked ? `0 0 ${trendSize.width} ${trendSize.height}` : '0 0 680 310'}
						class="line-chart"
						role="group"
						aria-label={`Big Mac and CPI price trends for ${selected.country}`}
					>
						{#each [0, 1, 2, 3, 4] as step}
							{@const value = lowest + ((highest - lowest) * step) / 4}
							<line x1={plotLeft} y1={y(value)} x2={plotRight} y2={y(value)} stroke="#ddd5c6" />
							<text x={plotLeft - 8} y={y(value) + 4} text-anchor="end" font-size="11">
								{number(value)}
							</text>
						{/each}

						<polyline
							points={points('bigMac')}
							fill="none"
							stroke="#c93935"
							stroke-width="3"
						/>

						<polyline
							points={points('cpi')}
							fill="none"
							stroke="#218b9d"
							stroke-width="3"
						/>

						{#each trend as row (row.year)}
							{#each ['bigMac', 'cpi'] as value}
								{@const metric = value as TrendMetric}
								<circle
									class="trend-point"
									class:inspected={!!trendTipPoint && trendTip?.year === row.year && trendTip.metric === metric}
									cx={x(row.year)} cy={y(row[metric])} r="5"
									fill={metric === 'bigMac' ? '#c93935' : '#218b9d'}
									role="button" tabindex="0"
									aria-label={trendPointLabel(row, metric)}
									aria-describedby={trendTipPoint && trendTip?.year === row.year && trendTip.metric === metric ? `${instanceId}-trend-tooltip` : undefined}
									onpointerenter={() => showTrendPoint(row, metric)}
									onpointerleave={leaveTrendPoint}
									onfocus={() => showTrendPoint(row, metric)}
									onblur={() => (trendTip = null)}
									onclick={() => toggleTrendPoint(row, metric)}
									onkeydown={(event) => trendPointKey(event, row, metric)}
								/>
							{/each}
						{/each}

						{#each yearTicks as year}
							<line x1={x(year)} y1={plotBottom} x2={x(year)} y2={plotBottom + 5} stroke="#777" />
							<text
								x={x(year)}
								y={plotBottom + (linked ? 20 : 25)}
								text-anchor={year === startYear ? 'start' : year === endYear ? 'end' : 'middle'}
								font-size="12"
							>
								{year}
							</text>
						{/each}

						{#if !linked}<text x="28" y="140" transform="rotate(-90 28 140)" text-anchor="middle" font-size="12">
							Index (start year = 100)
						</text>
						<text x="365" y="298" text-anchor="middle" font-size="12">Year</text>{/if}
					</svg>
					</div>

					{#if trendTipPoint && trendTip}
						<div class="trend-tooltip" id={`${instanceId}-trend-tooltip`} role="tooltip">
							<strong>{trendTip.country} · {trendTipPoint.year}</strong>
							<span>Big Mac index: {number(trendTipPoint.bigMac)}</span>
							<span>CPI index: {number(trendTipPoint.cpi)}</span>
						</div>
					{/if}

					<p class="note trend-note">
						{#if linked}Index: {startYear} = 100. Hover, focus or tap for values; Escape closes.{:else}
						Both lines start at 100 in {startYear}. Hover, focus, or tap a point for both values.
						Tap again or press Escape to close. Only years with data are plotted.
						{/if}
					</p>
				</div>
			{:else if linked}
				<div class="selection-prompt"><h3>Price and CPI trends</h3><p>Select a country in any chart or the table to see its yearly Big Mac and CPI indices here.</p></div>
			{/if}
		{/if}
	{/if}

	{#if linked}
		<details class="methodology">
			<summary>Calculation and sources</summary>
			<p>Real price change = ((price end / price start) / (CPI end / CPI start) − 1) × 100. Red means prices rose after inflation; blue means they fell. Calculations use local-currency Big Mac prices.</p>
			<p>Sources: The Economist Big Mac Index and World Bank indicator FP.CPI.TOTL (2010 = 100). CPI represents general inflation, not food inflation alone.</p>
		</details>
	{:else}
		<p class="source">
			Sources: The Economist Big Mac Index and World Bank indicator FP.CPI.TOTL (2010 = 100).
			Calculations use local-currency Big Mac prices. CPI represents general inflation, not food
			inflation alone.
		</p>
	{/if}
</div>

<style>
	.inflation-box {
		width: 100%;
		box-sizing: border-box;
		background: #fffdf7;
		padding: 20px;
		border-radius: 16px;
		border: 1px solid #e6dcc6;
		color: #29251f;
		font-family: inherit;
	}

	h3 {
		margin: 0 0 10px;
		font-size: 25px;
	}

	.description {
		font-size: 14px;
		line-height: 1.6;
	}

	.filters {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 10px;
		margin: 22px 0;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 12px;
		font-weight: bold;
	}

	select {
		width: 100%;
		min-width: 0;
		padding: 10px;
		border: 1px solid #d4c7ac;
		border-radius: 7px;
		background: white;
		color: #29251f;
	}

	.instructions {
		padding: 12px;
		border-radius: 8px;
		background: #fff0c4;
		font-size: 13px;
		line-height: 1.6;
	}

	.legend {
		display: flex;
		gap: 16px;
		flex-wrap: wrap;
		margin: 18px 0;
		font-size: 12px;
	}

	.legend span {
		display: flex;
		gap: 6px;
		align-items: center;
	}

	.legend i {
		width: 11px;
		height: 11px;
		display: inline-block;
		border-radius: 2px;
	}

	.red {
		background: #c93935;
	}

	.blue {
		background: #218b9d;
	}

	.metric-axis-label {
		margin: 0 0 6px;
		color: #6b665c;
		font-size: 11px;
		font-weight: 600;
		text-align: center;
	}

	.bar-readout {
		box-sizing: border-box;
		min-height: 3.65em;
		margin-bottom: 6px;
		padding: 4px 8px;
		border-radius: 6px;
		background: #fff0c4;
		font-size: 0.75rem;
		line-height: 1.4;
	}

	.bar-metrics {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.8em;
		font-variant-numeric: tabular-nums;
	}

	.chart-axis,
	.country-chart {
		padding-right: 4px;
		scrollbar-gutter: stable;
	}

	.chart-axis {
		overflow: hidden;
	}

	.axis-ticks {
		grid-column: 2;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		margin-inline: 2%;
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: #6b665c;
	}

	.axis-ticks span:nth-child(2) {
		text-align: center;
	}

	.axis-ticks span:last-child {
		text-align: right;
	}

	.country-chart {
		max-height: 400px;
		overflow-y: auto;
	}

	.chart-axis,
	.country-chart {
		--row-columns: 95px minmax(0, 1fr) 78px;
		--row-gap: 8px;
	}

	.axis-row,
	.country-row {
		display: grid;
		grid-template-columns: var(--row-columns);
		padding-inline: 5px;
		align-items: center;
		gap: var(--row-gap);
	}

	.country-row {
		width: 100%;
		padding: 9px 5px;
		border: none;
		border-bottom: 1px solid #eee5d5;
		background: transparent;
		color: #29251f;
		text-align: left;
		cursor: pointer;
		font-family: inherit;
	}

	.country-row:hover,
	.country-row.active {
		background: #fff0c4;
	}

	.country-row:focus-visible {
		outline: 3px solid var(--tomato-contrast, #a8342d);
		outline-offset: -3px;
	}

	.country-row.cross-hover {
		background: #efe9dc;
		box-shadow: inset 0 0 0 2px #5f5b51;
	}

	.country-row.picked {
		border-left: 4px solid var(--selection-color);
		padding-left: 5px;
	}

	.selection-prompt {
		border-top: 2px solid #e6d4aa;
		margin-top: 20px;
		padding-top: 16px;
		font-size: 0.8rem;
		line-height: 1.6;
		color: #6b665c;
	}

	.country-name {
		font-size: 12px;
		overflow-wrap: anywhere;
	}

	.bar-space {
		position: relative;
		display: block;
		height: 20px;
		background: #f5f1e9;
	}

	.zero {
		position: absolute;
		left: 50%;
		height: 100%;
		border-left: 1px solid #777;
	}

	.bar {
		position: absolute;
		top: 3px;
		height: 14px;
		border-radius: 2px;
	}

	.positive {
		background: #c93935;
	}

	.negative {
		background: #218b9d;
	}

	.value {
		text-align: right;
		font-size: 11px;
		white-space: nowrap;
	}

	.note {
		font-size: 11px;
		color: #6b665c;
		line-height: 1.6;
	}

	.omissions {
		margin: 12px 0;
	}

	.details {
		border-top: 2px solid #e6d4aa;
		margin-top: 28px;
		padding-top: 20px;
	}

	.numbers {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
		margin: 20px 0;
	}

	.numbers div {
		background: #f4ebd9;
		padding: 12px;
		border-radius: 8px;
	}

	.numbers small {
		display: block;
		margin-bottom: 8px;
		font-size: 11px;
	}

	.numbers strong {
		font-size: 18px;
	}

	.finding {
		background: #fff1cb;
		border-left: 4px solid #e9ae3e;
		padding: 12px;
		font-size: 13px;
		line-height: 1.7;
	}

	.line-chart {
		width: 100%;
		height: auto;
		display: block;
		background: white;
	}

	.trend-point {
		cursor: pointer;
		stroke: transparent;
		stroke-width: 16px;
		pointer-events: all;
	}

	.trend-point:focus-visible,
	.trend-point.inspected {
		outline: 3px solid #29251f;
		outline-offset: 2px;
	}

	.trend-tooltip {
		display: grid;
		gap: 3px;
		margin: 8px 0;
		padding: 10px 12px;
		border: 1px solid #d4c7ac;
		border-radius: 8px;
		background: #fff0c4;
		color: #29251f;
		font-size: 0.75rem;
		line-height: 1.5;
	}

	.source {
		margin-top: 24px;
		font-size: 11px;
		color: #756e63;
		line-height: 1.6;
	}

	.inflation-box.linked {
		position: relative;
		display: flex;
		flex-direction: column;
		height: var(--linked-panel-height, 520px);
		min-width: 0;
		min-height: 0;
		padding: 12px;
	}

	.linked > h3 {
		font-size: 1.05rem;
		line-height: 1.25;
		margin: 0 0 5px;
	}

	.linked .description {
		font-size: .75rem;
		line-height: 1.4;
		margin: 0 0 7px;
	}

	.linked .chart-axis,
	.linked .country-chart {
		--row-columns: minmax(85px, .95fr) minmax(0, 1fr) 62px;
		--row-gap: 5px;
		scrollbar-width: thin;
	}

	.linked .axis-row,
	.linked .country-row {
		border-left: 4px solid transparent;
	}

	.linked .bar-readout {
		font-size: 10px;
	}

	.linked .country-chart {
		flex: 1 1 0;
		min-height: 70px;
		max-height: none;
		overscroll-behavior: contain;
	}

	.linked .country-row {
		box-sizing: border-box;
		min-height: 32px;
		padding-top: 5px;
		padding-bottom: 5px;
	}

	.linked .country-name,
	.linked .value {
		font-size: .7rem;
	}

	.linked .country-row.picked {
		background: #fff0c4;
		font-weight: 750;
	}

	.linked .country-row.picked .bar {
		outline: 2px solid #392b23;
		outline-offset: 1px;
	}

	.linked .legend {
		gap: 7px;
		font-size: .65rem;
		line-height: 1.3;
		margin: 0 0 6px;
	}

	.linked .metric-axis-label {
		font-size: 10px;
		margin-bottom: 5px;
	}

	.linked .bar-note {
		margin: 5px 0 7px;
		font-size: 10px;
		line-height: 1.3;
	}

	.linked .details,
	.linked .selection-prompt {
		position: relative;
		flex: 0 0 clamp(235px, calc(var(--linked-panel-height, 520px) * .52), 280px);
		box-sizing: border-box;
		min-height: 0;
		border-top: 1px solid #e6d4aa;
		margin: 0;
		padding-top: 8px;
	}

	.linked .details {
		display: grid;
		grid-template-rows: auto auto auto minmax(0, 1fr) auto;
	}

	.linked .details h3,
	.linked .selection-prompt h3 {
		font-size: .85rem;
		line-height: 1.3;
		margin: 0 0 5px;
	}

	.linked .selection-prompt p {
		font-size: .8rem;
		line-height: 1.5;
		color: #6b665c;
	}

	.linked .numbers {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		margin: 0 0 6px;
		gap: 5px;
	}

	.linked .numbers div {
		padding: 5px 6px;
	}

	.linked .numbers small {
		font-size: 10px;
		margin-bottom: 3px;
	}

	.linked .numbers strong {
		font-size: .8rem;
	}

	.linked .trend-stage {
		min-width: 0;
		min-height: 0;
	}

	.linked .line-chart {
		height: 100%;
	}

	.linked .trend-note {
		margin: 5px 0 0;
		font-size: 10px;
		line-height: 1.3;
	}

	.linked .trend-tooltip {
		position: absolute;
		z-index: 2;
		left: 48px;
		right: 8px;
		bottom: 34px;
		margin: 0;
		padding: 7px 9px;
		font-size: 11px;
		pointer-events: none;
	}

	.methodology {
		margin-top: 5px;
		font-size: 10px;
		line-height: 1.4;
		color: #6b665c;
	}

	.methodology summary {
		cursor: pointer;
	}

	.methodology summary:focus-visible {
		outline: 3px solid var(--tomato-contrast, #a8342d);
		outline-offset: 2px;
	}

	.methodology[open] {
		position: absolute;
		z-index: 3;
		bottom: 10px;
		left: 10px;
		right: 10px;
		max-height: 50%;
		overflow: auto;
		padding: 10px;
		border: 1px solid #d4c7ac;
		border-radius: 8px;
		background: #fffdf7;
		box-shadow: 0 3px 12px #392b2326;
	}

	@media (max-width: 650px) {
		.inflation-box {
			padding: 12px;
		}

		.filters {
			grid-template-columns: 1fr;
		}

		.chart-axis,
		.country-chart {
			--row-columns: 75px minmax(0, 1fr) 70px;
			--row-gap: 5px;
		}

		.axis-ticks {
			font-size: 10px;
		}

		.country-name,
		.value {
			font-size: 10px;
		}

		.numbers {
			grid-template-columns: 1fr;
		}
	}
</style>
