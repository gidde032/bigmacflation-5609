<script lang="ts">
	import { onMount } from 'svelte';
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

	let maxRealChange = $derived(Math.max(1, ...results.map((row) => Math.abs(row.realChange))));

	let selected = $derived(
		linked
			? results.find((row) => row.country === linked.activeCountry)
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
		return linked ? linked.selections.some((pick) => pick.country === country) : selected?.country === country;
	}

	function selectionColor(country: string) {
		const pick = linked?.selections.find((item) => item.country === country);
		return pick ? HIGHLIGHT_COLORS[pick.slot] : 'transparent';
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

	function x(year: number) {
		return 100 + ((year - startYear) / (endYear - startYear)) * 530;
	}

	function y(value: number) {
		return 245 - ((value - lowest) / (highest - lowest)) * 210;
	}

	function points(type: 'bigMac' | 'cpi') {
		return trend.map((row) => `${x(row.year)},${y(row[type])}`).join(' ');
	}

	function number(value: number) {
		return value.toFixed(1);
	}

	function signedPercent(value: number) {
		return `${value > 0 ? '+' : ''}${number(value)}%`;
	}
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') trendTip = null; }} />

<div class="inflation-box" class:linked={!!linked} role="group" aria-labelledby={`${instanceId}-title`}>
	<h3 id={`${instanceId}-title`}>Did Big Macs outpace inflation?</h3>

	<p class="description">
		Compare the change in Big Mac prices after accounting for general consumer price inflation.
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
				<strong>How to explore:</strong> Select a time period and region. Click a country below to
				see its price and inflation trends.
			</p>
			{/if}

			<div class="legend">
				<span><i class="red"></i> Big Mac price rose after inflation</span>
				<span><i class="blue"></i> Big Mac price fell after inflation</span>
			</div>

			<p class="metric-axis-label">Big Mac price change after inflation (%)</p>

			<div class="country-chart" aria-label="Country real price changes">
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
						onpointerenter={() => hoverCountry(row.country)}
						onpointerleave={() => hoverCountry(null)}
						onfocus={() => hoverCountry(row.country)}
						onblur={() => hoverCountry(null)}
						title={`${row.country}: ${signedPercent(row.realChange)} after inflation`}
					>
						<span class="country-name">{row.country}</span>

						<span class="bar-space">
							<span class="zero"></span>
							<span
								class="bar"
								class:positive={row.realChange >= 0}
								class:negative={row.realChange < 0}
								style:left={row.realChange >= 0
									? '50%'
									: 50 - (Math.abs(row.realChange) / maxRealChange) * 48 + '%'}
								style:width={(Math.abs(row.realChange) / maxRealChange) * 48 + '%'}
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

			<p class="note">
				Values show cumulative Big Mac price change after adjusting for cumulative CPI:
				((price end / price start) / (CPI end / CPI start) - 1) × 100. Red means prices rose in real terms;
				blue means they fell.
			</p>

			{#if selected && trend.length > 0}
				<div class="details">
					<h3>{selected.country}: A closer look</h3>

					<div class="numbers">
						<div>
							<small>Big Mac price change</small>
							<strong>{signedPercent(selected.bigMacChange)}</strong>
						</div>

						<div>
							<small>General inflation</small>
							<strong>{signedPercent(selected.inflationChange)}</strong>
						</div>

						<div>
							<small>Real price change</small>
							<strong>{signedPercent(selected.realChange)}</strong>
						</div>
					</div>

					<p class="finding">
						Between {startYear} and {endYear}, Big Mac prices in {selected.country}
						{#if selected.realChange > 0}
							rose {number(selected.realChange)}% after adjustment for general inflation.
						{:else if selected.realChange < 0}
							fell {number(Math.abs(selected.realChange))}% relative to general prices.
						{:else}
							kept pace with general prices.
						{/if}
					</p>

					<div class="legend">
						<span><i class="red"></i> Big Mac price index</span>
						<span><i class="blue"></i> CPI index</span>
					</div>

					<svg
						viewBox="0 0 680 310"
						class="line-chart"
						role="group"
						aria-label={`Big Mac and CPI price trends for ${selected.country}`}
					>
						{#each [0, 1, 2, 3, 4] as step}
							{@const value = lowest + ((highest - lowest) * step) / 4}
							<line x1="100" y1={y(value)} x2="630" y2={y(value)} stroke="#ddd5c6" />
							<text x="88" y={y(value) + 4} text-anchor="end" font-size="11">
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
							<line x1={x(year)} y1="245" x2={x(year)} y2="250" stroke="#777" />
							<text
								x={x(year)}
								y="270"
								text-anchor={year === startYear ? 'start' : year === endYear ? 'end' : 'middle'}
								font-size="12"
							>
								{year}
							</text>
						{/each}

						<text x="28" y="140" transform="rotate(-90 28 140)" text-anchor="middle" font-size="12">
							Index (start year = 100)
						</text>
						<text x="365" y="298" text-anchor="middle" font-size="12">Year</text>
					</svg>

					{#if trendTipPoint && trendTip}
						<div class="trend-tooltip" id={`${instanceId}-trend-tooltip`} role="tooltip">
							<strong>{trendTip.country} · {trendTipPoint.year}</strong>
							<span>Big Mac index: {number(trendTipPoint.bigMac)}</span>
							<span>CPI index: {number(trendTipPoint.cpi)}</span>
						</div>
					{/if}

					<p class="note">
						Both lines start at 100 in {startYear}. Hover, focus, or tap a point for both values.
						Tap again or press Escape to close. Only years with data are plotted.
					</p>
				</div>
			{:else if linked}
				<p class="selection-prompt">Select a country in any chart or the table to see its Big Mac and CPI trends here.</p>
			{/if}
		{/if}
	{/if}

	<p class="source">
		Sources: The Economist Big Mac Index and World Bank indicator FP.CPI.TOTL (2010 = 100).
		Calculations use local-currency Big Mac prices. CPI represents general inflation, not food
		inflation alone.
	</p>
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

	.country-chart {
		max-height: 400px;
		overflow-y: auto;
		padding-right: 4px;
	}

	.country-row {
		display: grid;
		grid-template-columns: 95px minmax(0, 1fr) 78px;
		align-items: center;
		gap: 8px;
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
		min-width: 0;
		padding: 20px 14px;
	}

	.linked > h3 {
		font-size: 1.05rem;
		line-height: 1.25;
	}

	.linked .description {
		font-size: 0.8rem;
	}

	.linked .country-chart {
		height: var(--linked-chart-height, 360px);
		max-height: var(--linked-chart-height, 360px);
		overscroll-behavior: contain;
	}

	.linked .country-row {
		grid-template-columns: minmax(70px, 0.9fr) minmax(0, 1fr) 62px;
		gap: 5px;
		min-height: 36px;
	}

	.linked .country-name,
	.linked .value {
		font-size: 0.7rem;
	}

	.linked .legend {
		gap: 7px;
		font-size: 0.65rem;
		margin: 14px 0;
	}

	.linked .details {
		margin-top: 20px;
		padding-top: 16px;
	}

	.linked .details h3 {
		font-size: 0.95rem;
		line-height: 1.3;
	}

	.linked .numbers {
		margin: 12px 0;
		gap: 5px;
	}

	.linked .numbers div {
		padding: 8px;
	}

	.linked .numbers strong {
		font-size: 0.9rem;
	}

	.linked .finding {
		font-size: 0.75rem;
	}

	@media (max-width: 650px) {
		.inflation-box {
			padding: 12px;
		}

		.filters {
			grid-template-columns: 1fr;
		}

		.country-row {
			grid-template-columns: 75px minmax(0, 1fr) 70px;
			gap: 5px;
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
