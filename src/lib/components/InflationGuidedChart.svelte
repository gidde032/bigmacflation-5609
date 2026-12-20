
<script lang="ts">
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { scale } from 'svelte/transition';
	import { base } from '$app/paths';
	import * as d3 from 'd3';

	let { step }: { step: number } = $props();

	type InflationRow = {
		country: string;
		iso_a3: string;
		year: number;
		local_price: number;
		cpi_index: number;
	};

	type PriceRow = {
		iso_a3: string;
		date: number;
		local_price: number;
		GDP_local: number;
	};

	type CountryResult = {
		name: string;
		realChange: number;
		affordabilityChange: number | null;
	};

	const featured = [
		'Uruguay',
		'Poland',
		'Malaysia',
		'Japan',
		'China',
		'Indonesia',
		'South Korea',
		'Mexico'
	];

	let inflationData = $state<InflationRow[]>([]);
	let priceData = $state<PriceRow[]>([]);
	let loading = $state(true);
	let error = $state('');
	let reducedMotion = $state(false);

	onMount(() => {
		const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		const onMotion = () => (reducedMotion = motionQuery.matches);
		onMotion();
		motionQuery.addEventListener('change', onMotion);
		return () => motionQuery.removeEventListener('change', onMotion);
	});

	onMount(async () => {
		try {
			const [inflationRows, priceRows] = await Promise.all([
				d3.csv(
					base + '/data/bigmac_cpi_merged.csv',
					d3.autoType
				),
				d3.csv(
					base + '/data/bigmac_clean.csv',
					d3.autoType
				)
			]);

			inflationData = inflationRows as unknown as InflationRow[];
			priceData = priceRows as unknown as PriceRow[];
		} catch {
			error = 'Could not load the chart data.';
		} finally {
			loading = false;
		}
	});

	let allResults = $derived.by(() => {
		const countries = [
			...new Set(inflationData.map((row) => row.country))
		];

		const answer: CountryResult[] = [];

		for (const country of countries) {
			const start = inflationData.find(
				(row) =>
					row.country === country &&
					row.year === 2004
			);

			const end = inflationData.find(
				(row) =>
					row.country === country &&
					row.year === 2024
			);

			if (!start || !end) continue;
			if (start.local_price <= 0 || end.local_price <= 0) continue;
			if (start.cpi_index <= 0 || end.cpi_index <= 0) continue;

			const priceRatio = end.local_price / start.local_price;
			const cpiRatio = end.cpi_index / start.cpi_index;

			const realChange = (priceRatio / cpiRatio - 1) * 100;

			const priceStart = priceData.find(
				(row) =>
					row.iso_a3 === start.iso_a3 &&
					row.date === 2004
			);

			const priceEnd = priceData.find(
				(row) =>
					row.iso_a3 === start.iso_a3 &&
					row.date === 2024
			);

			let affordabilityChange: number | null = null;

			if (
				priceStart &&
				priceEnd &&
				priceStart.GDP_local > 0 &&
				priceEnd.GDP_local > 0 &&
				priceStart.local_price > 0 &&
				priceEnd.local_price > 0
			) {
				const first =
					priceStart.GDP_local / priceStart.local_price;

				const last =
					priceEnd.GDP_local / priceEnd.local_price;

				affordabilityChange = (last / first - 1) * 100;
			}

			answer.push({
				name: country,
				realChange,
				affordabilityChange
			});
		}

		return answer;
	});

	let countryResults = $derived.by(() => {
		const chosen = allResults.filter((row) =>
			featured.includes(row.name)
		);

		if (step < 4) {
			return [...chosen].sort((a, b) => {
				if (a.affordabilityChange === null) return 1;
				if (b.affordabilityChange === null) return -1;

				return b.affordabilityChange - a.affordabilityChange;
			});
		}

		return [...chosen].sort(
			(a, b) => b.realChange - a.realChange
		);
	});

	let maxChange = $derived(
		Math.max(
			1,
			...countryResults.map((row) => Math.abs(row.realChange))
		)
	);

	let positiveCount = $derived(
		allResults.filter((row) => row.realChange > 0).length
	);

	let focusCountries = $derived(
		step === 2
			? ['Uruguay']
			: step === 3
				? ['Japan', 'Indonesia']
				: []
	);

	function isDimmed(country: string) {
		return (
			focusCountries.length > 0 &&
			!focusCountries.includes(country)
		);
	}

	function percentage(value: number) {
		return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
	}

	function countryChange(country: string) {
		return allResults.find((row) => row.name === country)?.realChange;
	}

	function countryLabel(country: string) {
		const change = countryChange(country);

		if (change === undefined) return 'No data';

		return percentage(change);
	}

	let detailCountry = $derived(
		step === 3 ? 'Japan' : 'Uruguay'
	);

	let detailRows = $derived.by(() => {
		const rows = inflationData
			.filter(
				(row) =>
					row.country === detailCountry &&
					row.year >= 2004 &&
					row.year <= 2024 &&
					row.local_price > 0 &&
					row.cpi_index > 0
			)
			.sort((a, b) => a.year - b.year);

		if (rows.length === 0 || rows[0].year !== 2004) {
			return [];
		}

		const first = rows[0];

		return rows.map((row) => ({
			year: row.year,
			price: (row.local_price / first.local_price) * 100,
			cpi: (row.cpi_index / first.cpi_index) * 100
		}));
	});

	let chartMax = $derived(
		Math.max(
			120,
			...detailRows.map((row) =>
				Math.max(row.price, row.cpi)
			)
		)
	);

	function x(year: number) {
		return 35 + ((year - 2004) / 20) * 430;
	}

	function y(value: number) {
		return 170 - ((value - 100) / (chartMax - 100)) * 145;
	}

	function linePath(type: 'price' | 'cpi') {
		return (
			d3
				.line<{ year: number; price: number; cpi: number }>()
				.x((row) => x(row.year))
				.y((row) => y(row[type]))(detailRows) ?? ''
		);
	}
</script>

<figure class="guided-chart">
	<div class="chart-header">
		<div>
			<p class="overline">SAUCE & PICKLES · VIZ 3</p>
			<h3>Did Big Macs beat inflation?</h3>
		</div>

		<div class="burger" aria-hidden="true">
			<span class="bun"></span>
			<span class="pickle" class:show={step >= 1}></span>
			<span class="sauce" class:show={step >= 2}></span>
			<span class="patty"></span>
			<span class="bottom-bun"></span>
		</div>
	</div>

	{#if loading}
		<p class="message">Loading the inflation story...</p>
	{:else if error}
		<p class="message">{error}</p>
	{:else}
		<div class="chart-body" class:with-detail={step >= 2 && step <= 4 && detailRows.length > 0}>

			<div class="stage-message">
				{#if step === 1}
					<span class="stage-tag">THE NEXT QUESTION</span>
					<strong>Affordability and inflation are not the same thing.</strong>
					<p>
						These countries are ordered by their change in affordability.
						Their bars show inflation-adjusted price changes.
					</p>

				{:else if step === 2}
					<span class="stage-tag">COUNTRY SPOTLIGHT</span>
					<strong>Uruguay: {countryLabel('Uruguay')} after inflation</strong>
					<p>
						Even after accounting for general inflation,
						Big Mac prices rose sharply in Uruguay.
					</p>

				{:else if step === 3}
					<span class="stage-tag">REGIONAL COMPARISON</span>
					<strong>One region. Two very different results.</strong>
					<p>
						Japan and Indonesia show why we cannot assume
						countries in the same region follow the same trend.
					</p>

				{:else if step === 4}
					<span class="stage-tag">THE BIG PICTURE</span>
					<strong>
						{positiveCount} of {allResults.length} countries beat inflation.
					</strong>
					<p>
						The bars are now ranked by real Big Mac price change
						instead of affordability change.
					</p>

				{:else}
					<span class="stage-tag">THREE DIFFERENT PERSPECTIVES</span>
					<strong>Price. Affordability. Inflation.</strong>
					<p>
						Each measure gives us a different way to
						understand Big Mac prices around the world.
					</p>
				{/if}
			</div>

			{#if step === 2}
				<div class="annotation" class:visible={step === 2}>
					<span class="annotation-symbol">↑</span>
					<div>
						<strong>Uruguay is our standout.</strong>
						<p>
							{countryLabel('Uruguay')} real price change from
							2004 to 2024.
						</p>
					</div>
				</div>
			{/if}

			{#if step === 3}
				<div class="comparison">
					<div class="comparison-item">
						<span class="comparison-country">Japan</span>
						<strong class="positive-text">
							{countryLabel('Japan')}
						</strong>
						<small>Big Mac prices outpaced CPI</small>
					</div>

					<div class="comparison-divider">VS</div>

					<div class="comparison-item">
						<span class="comparison-country">Indonesia</span>
						<strong class="negative-text">
							{countryLabel('Indonesia')}
						</strong>
						<small>Big Mac prices lagged CPI</small>
					</div>
				</div>
			{/if}

			<div class="bar-heading">
				<span>Country</span>
				<span>Real price change · 2004–2024</span>
			</div>

			<div class="bars">
				{#each countryResults as row (row.name)}
					<div
						class="country-row"
						class:dim={isDimmed(row.name)}
						class:focus={focusCountries.includes(row.name)}
						animate:flip={{ duration: reducedMotion ? 0 : 650 }}
					>
						<span class="country-name">{row.name}</span>

						<div class="bar-track">
							<span class="zero-line"></span>

							<span
								class="bar"
								in:scale={{ duration: reducedMotion ? 0 : 850, start: 0, opacity: 1 }}
								class:positive={row.realChange >= 0}
								class:negative={row.realChange < 0}
								style:left={row.realChange >= 0
									? '50%'
									: `${50 - (Math.abs(row.realChange) / maxChange) * 47}%`}
								style:width={`${(Math.abs(row.realChange) / maxChange) * 47}%`}
							></span>
						</div>

						<span
							class="number"
							class:positive-text={row.realChange > 0}
							class:negative-text={row.realChange < 0}
						>
							{percentage(row.realChange)}
						</span>
					</div>
				{/each}
			</div>

			{#if step === 4}
				<div class="annotation big-picture">
					<span class="annotation-symbol">↕</span>
					<div>
						<strong>The ranking has changed.</strong>
						<p>
							The order now reflects inflation-adjusted Big Mac
							price growth, not the change in affordability.
						</p>
					</div>
				</div>
			{/if}

			{#if step >= 2 && step <= 4 && detailRows.length > 0}
				<div class="detail">
					<h4>
						{detailCountry}: Big Mac price vs. CPI
					</h4>

					<div class="line-key">
						<span><i class="red"></i> Big Mac</span>
						<span><i class="blue"></i> CPI</span>
					</div>

					{#key detailCountry}
						<svg
							viewBox="0 0 500 200"
							role="img"
							aria-label={`Big Mac price and CPI trends for ${detailCountry}`}
						>
							<line
								x1="35"
								y1="170"
								x2="465"
								y2="170"
								stroke="#c9c0b4"
							/>

							<path
								class="trend-line red-line"
								d={linePath('price')}
								pathLength="1"
							/>

							<path
								class="trend-line blue-line"
								d={linePath('cpi')}
								pathLength="1"
							/>

							<text x="35" y="191" font-size="12">2004</text>
							<text
								x="465"
								y="191"
								text-anchor="end"
								font-size="12"
							>2024</text>
							<text x="35" y="15" font-size="11">
								Start year = 100
							</text>
						</svg>
					{/key}

					<p class="line-note">
						Both lines start at 100 in 2004.
						A steeper Big Mac line means burger prices
						grew faster than general consumer prices.
					</p>
				</div>
			{/if}

			{#if step === 5}
				<div class="explore-message">
					<span class="explore-icon">↓</span>
					<div>
						<strong>Now explore the data yourself</strong>
						<p>
							Scroll down to change the years,
							filter by region, and select countries.
						</p>
					</div>
				</div>
			{/if}

		</div>
	{/if}

	<figcaption>
		Real price change adjusts local Big Mac prices for inflation.
		<span class="positive-text">Positive values</span> mean prices outpaced CPI.
		<span class="negative-text">Negative values</span> mean prices lagged CPI.
	</figcaption>
</figure>

<style>
	.guided-chart {
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 10px;
		border-radius: 16px;
		background: #d99518;
		box-shadow: 0 6px 15px rgb(57 43 35 / 15%);
	}

	.chart-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px;
		border-radius: 8px 8px 0 0;
		background: #fffdf8;
	}

	.overline {
		margin: 0 0 5px;
		color: #92652f;
		font-size: 10px;
		font-weight: bold;
		letter-spacing: 1px;
	}

	.chart-header h3 {
		margin: 0;
		color: #392b23;
		font-size: 17px;
	}

	.chart-body {
		padding: 8px 12px;
		background: #fffdf8;
	}

	.stage-message {
		margin-bottom: 8px;
		padding: 8px;
		border-left: 4px solid #c93935;
		border-radius: 6px;
		background: #fff1cd;
	}

	.stage-tag {
		display: block;
		margin-bottom: 5px;
		color: #a33e29;
		font-size: 9px;
		font-weight: bold;
		letter-spacing: 1px;
	}

	.stage-message strong {
		display: block;
		color: #392b23;
		font-size: 13px;
		line-height: 1.5;
	}

	.stage-message p {
		margin: 5px 0 0;
		color: #65584a;
		font-size: 11px;
		line-height: 1.5;
	}

	.annotation {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 8px 0;
		padding: 6px;
		border: 1px solid #efcc8e;
		border-radius: 8px;
		background: #fff8e8;
		animation: appear 400ms ease both;
	}

	.annotation-symbol {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		flex-shrink: 0;
		border-radius: 50%;
		background: #c93935;
		color: white;
		font-size: 17px;
		font-weight: bold;
	}

	.annotation strong {
		display: block;
		font-size: 12px;
	}

	.annotation p {
		margin: 3px 0 0;
		color: #685f50;
		font-size: 11px;
		line-height: 1.5;
	}

	.comparison {
		display: grid;
		grid-template-columns: 1fr 30px 1fr;
		align-items: center;
		gap: 8px;
		margin: 8px 0;
		animation: appear 400ms ease both;
	}

	.comparison-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 6px;
		border: 1px solid #e6dcc6;
		border-radius: 8px;
		background: #fffdf8;
	}

	.comparison-country {
		font-size: 11px;
		font-weight: bold;
	}

	.comparison-item strong {
		font-size: 21px;
	}

	.comparison-item small {
		color: #6b665c;
		font-size: 10px;
		line-height: 1.3;
	}

	.comparison-divider {
		color: #867a68;
		font-size: 10px;
		font-weight: bold;
		text-align: center;
	}

	.positive-text {
		color: #c93935;
	}

	.negative-text {
		color: #16758a;
	}

	.bar-heading {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin: 6px 0;
		color: #756e63;
		font-size: 10px;
	}

	.bars {
		display: flex;
		flex-direction: column;
	}

	.country-row {
		display: grid;
		grid-template-columns: 82px minmax(0, 1fr) 57px;
		align-items: center;
		gap: 7px;
		min-height: 25px;
		padding: 2px 4px;
		border-bottom: 1px solid #eee5d5;
		transition: opacity 350ms ease, background 350ms ease;
	}

	.country-row.dim {
		opacity: 0.22;
	}

	.country-row.focus {
		border-radius: 5px;
		background: #fff0c4;
	}

	.country-name,
	.number {
		font-size: 11px;
	}

	.number {
		text-align: right;
		white-space: nowrap;
		font-weight: bold;
	}

	.bar-track {
		position: relative;
		height: 17px;
		background: #f1eee6;
	}

	.zero-line {
		position: absolute;
		top: 0;
		left: 50%;
		height: 100%;
		border-left: 1px solid #888;
	}

	.bar {
		position: absolute;
		top: 3px;
		height: 11px;
		border-radius: 2px;
		transition: width 500ms ease, left 500ms ease;
	}

	.positive {
		background: #c93935;
		transform-origin: left center;
	}

	.negative {
		background: #218b9d;
		transform-origin: right center;
	}

	.detail {
		margin-top: 8px;
		padding-top: 6px;
		border-top: 1px solid #e6dcc6;
		animation: appear 400ms ease both;
	}

	.detail h4 {
		margin: 0 0 4px;
		font-size: 13px;
	}

	.line-key {
		display: flex;
		gap: 14px;
		margin-bottom: 4px;
		font-size: 11px;
	}

	.line-key span {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.line-key i {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}

	.red {
		background: #c93935;
	}

	.blue {
		background: #218b9d;
	}

	svg {
		display: block;
		width: 100%;
		height: clamp(5rem, calc(100svh - var(--story-viz-top, 5.5rem) - 36.5rem), 12rem);
		background: white;
	}

	.trend-line {
		fill: none;
		stroke-width: 3;
		stroke-linejoin: round;
		stroke-linecap: round;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		animation: draw-line 1.5s ease forwards;
	}

	.red-line {
		stroke: #c93935;
	}

	.blue-line {
		stroke: #218b9d;
		animation-delay: 250ms;
	}

	@keyframes draw-line {
		to {
			stroke-dashoffset: 0;
		}
	}

	.line-note {
		margin: 4px 0 0;
		color: #756e63;
		font-size: 10px;
		line-height: 1.5;
	}

	.explore-message {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 15px;
		padding: 14px;
		border-radius: 8px;
		background: #e8f1d7;
		animation: appear 400ms ease both;
	}

	.explore-icon {
		font-size: 24px;
		color: #537c31;
	}

	.explore-message strong {
		display: block;
		font-size: 12px;
	}

	.explore-message p {
		margin: 4px 0 0;
		font-size: 11px;
		line-height: 1.5;
	}

	@keyframes appear {
		from {
			opacity: 0;
			transform: translateY(8px);
		}

		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.message {
		margin: 0;
		padding: 20px;
		background: white;
	}

	figcaption {
		padding: 6px 12px;
		border-radius: 0 0 8px 8px;
		background: #fffdf8;
		color: #756e63;
		font-size: 10px;
		line-height: 1.5;
	}

	.burger {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 58px;
		flex-shrink: 0;
	}

	.burger span {
		display: block;
	}

	.bun {
		width: 40px;
		height: 14px;
		border-radius: 30px 30px 4px 4px;
		background: #e9ab42;
	}

	.pickle {
		width: 35px;
		height: 5px;
		border-radius: 8px;
		background: #769344;
		opacity: 0;
		transform: translateX(-30px);
		transition: all 500ms ease;
	}

	.sauce {
		width: 40px;
		height: 6px;
		border-radius: 8px;
		background: #d95829;
		opacity: 0;
		transform: translateX(30px);
		transition: all 500ms ease;
	}

	.pickle.show,
	.sauce.show {
		opacity: 1;
		transform: translateX(0);
	}

	.patty {
		width: 43px;
		height: 10px;
		border-radius: 5px;
		background: #75462e;
	}

	.bottom-bun {
		width: 40px;
		height: 9px;
		border-radius: 3px 3px 10px 10px;
		background: #e9ab42;
	}

	/* Compact spotlights keep the selected bars and the line plot beside the active story card. */
	@media (max-width: 719.98px), (max-height: 560px) {
		.guided-chart {
			padding: 6px;
		}

		.chart-header {
			padding: 4px 8px;
		}

		.chart-header h3 {
			font-size: 14px;
		}

		.overline,
		.burger,
		.stage-tag,
		.stage-message p,
		.annotation,
		.comparison {
			display: none;
		}

		.chart-body {
			padding: 6px 8px;
		}

		.stage-message {
			margin-bottom: 4px;
			padding: 4px 6px;
		}

		.stage-message strong {
			font-size: 11px;
			line-height: 1.3;
		}

		.country-row {
			grid-template-columns: 70px minmax(0, 1fr) 51px;
			gap: 5px;
			min-height: 22px;
			padding: 2px;
		}

		.country-row.dim {
			display: none;
		}

		.country-name,
		.number {
			font-size: 9px;
		}

		.detail h4 {
			font-size: 11px;
		}

		svg {
			height: clamp(4rem, calc(55svh - var(--story-viz-top, 5.5rem) - 13rem), 8rem);
		}

		figcaption {
			font-size: 9px;
			line-height: 1.3;
		}
	}

	/* On short screens, the bars and trend share the panel's height. */
	@media (min-width: 720px) and (max-height: 760px), (max-width: 719.98px) and (max-height: 720px) {
		.chart-body.with-detail {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			grid-template-areas:
				'message message'
				'spotlight spotlight'
				'heading detail'
				'bars detail'
				'annotation annotation';
			column-gap: 8px;
		}

		.stage-message {
			grid-area: message;
		}

		.comparison,
		.annotation {
			grid-area: spotlight;
		}

		.annotation.big-picture {
			grid-area: annotation;
		}

		.bar-heading {
			grid-area: heading;
		}

		.bars {
			grid-area: bars;
		}

		.detail {
			grid-area: detail;
			margin-top: 6px;
			padding-top: 0;
			border-top: 0;
		}

		svg {
			height: clamp(4rem, calc(100svh - var(--story-viz-top) - 10rem), 8rem);
		}

		figcaption {
			padding-top: 2px;
			padding-bottom: 2px;
		}
	}

	@media (min-width: 720px) and (max-height: 560px) {
		.country-row.dim {
			display: grid;
		}
	}

	@media (max-width: 719.98px) and (max-height: 720px) {
		.guided-chart {
			max-height: calc(55svh - var(--story-viz-top) - 0.75rem);
			overflow-y: auto;
		}

		svg {
			height: 4rem;
		}
	}

	@media (max-width: 719.98px) and (max-height: 620px) {
		.stage-message {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bar,
		.trend-line,
		.annotation,
		.comparison,
		.detail,
		.explore-message {
			animation: none;
			stroke-dashoffset: 0;
		}

		.country-row,
		.bar,
		.pickle,
		.sauce {
			transition: none;
		}
	}
</style>
