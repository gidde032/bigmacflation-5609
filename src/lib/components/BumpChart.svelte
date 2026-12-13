<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { base } from '$app/paths';
	import * as d3 from 'd3';
	import type { Row, Point, Series } from '$lib/bumpData';
	import { addDollarPrice, filterByRegion, inWindow, loadRows, rankByYear, toSeries } from '$lib/bumpData';
	import { HIGHLIGHT_COLORS, PRICE_END, PRICE_START, ordinal, type FeaturedCountry } from '$lib/priceStory';
	import { validPrice, type ExplorationRow, type LinkedChartState } from '$lib/exploration';
	import { initialScrub, movers, scrub, yearWindow, type Mover, type ScrubInput } from '$lib/yearScrub';
	import BumpCameraPanel from './BumpCameraPanel.svelte';

	type Props = {
		/** Countries selected on load, each with a fixed highlight colour slot. */
		featured?: FeaturedCountry[];
		linked?: LinkedChartState;
		dataRows?: ExplorationRow[];
		onCountryToggle?: (country: string) => void;
		onCountryHover?: (country: string | null) => void;
	};

	let { featured = [], linked, dataRows, onCountryToggle, onCountryHover }: Props = $props();
	const instanceId = $props.id();
	const titleId = `${instanceId}-bump-title`;
	const tooltipId = `${instanceId}-bump-tooltip`;
	const regionId = `${instanceId}-bump-region`;
	// The preselection applies once, at load; the reader's picks take over after that.
	const initialFeatured = untrack(() => featured);

	// Camera view: this same chart enlarged to fit the screen, with the year scrubber.
	let cameraView = $state(false);
	let scrubState = $state(initialScrub());
	let cameraPanel = $state<{ cancelGesture: () => void }>();
	let fit = $derived(!!linked || cameraView);

	let stageWidth = $state(360);
	let stageHeight = $state(400);
	let width = $derived(fit ? stageWidth : 720);
	let margin = $derived(linked
		? { top: 30, right: 110, bottom: 12, left: 28 }
		: cameraView
			? { top: 34, right: 156, bottom: 14, left: 34 }
			: { top: 34, right: 104, bottom: 14, left: 104 });
	let innerWidth = $derived(Math.max(1, width - margin.left - margin.right));
	const rowHeight = 19;
	const minRows = 8;
	const fullRanks = 38;
	let chartStartYear = $derived(linked?.startYear ?? PRICE_START);
	let chartLastYear = $derived(linked?.endYear ?? PRICE_END);
	const greyLine = '#a29d90';
	const highlightColors = HIGHLIGHT_COLORS;

	let rows = $state<Row[]>([]);
	let selectedRegion = $state('All');
	let ownHighlighted = $state(new Set<string>(initialFeatured.map((f) => f.name)));
	let highlighted = $derived(linked
		? new Set(linked.selectedCountry ? [linked.selectedCountry] : [])
		: ownHighlighted);
	let shownRegion = $derived(linked?.region ?? selectedRegion);

	onMount(async () => {
		if (linked) return;
		try {
			const data = await loadRows(base + '/data/bigmac_clean.csv');
			rows = inWindow(data, chartStartYear, chartLastYear);
		} catch (error) {
			console.error('Could not load bigmac_clean.csv', error);
		}
	});

	let sourceRows = $derived(inWindow(linked ? (dataRows ?? []).filter(validPrice) : rows, chartStartYear, chartLastYear));
	let fullRanked = $derived(rankByYear(filterByRegion(addDollarPrice(sourceRows), shownRegion)));
	// Restrict displayed countries only after ranking the entire reference region.
	let ranked = $derived(linked
		? fullRanked.filter((r) => linked.eligibleCountries.includes(r.name))
		: fullRanked);

	let series = $derived(toSeries(ranked));

	let rowIndex = $derived(d3.index(ranked, (r) => r.name, (r) => r.date));

	let countByYear = $derived(d3.rollup(fullRanked, (v) => v.length, (r) => r.date));

	let regions = $derived(['All', ...[...new Set(rows.map((r) => r.region))].sort()]);

	let x_scale = $derived.by(() => { 
		return d3.scaleLinear([chartStartYear, chartLastYear], [0, innerWidth]);
	});

	let maxRank = $derived(d3.max(fullRanked, (p) => p.rank) ?? fullRanks);

	let innerHeight = $derived(fit
		? Math.max(1, stageHeight - margin.top - margin.bottom)
		: (Math.max(maxRank, minRows) - 1) * rowHeight);

	let height = $derived(margin.top + innerHeight + margin.bottom);
	let linkedLabelSize = $derived(Math.min(11, Math.max(9, innerHeight / Math.max(1, maxRank - 1) * 0.96)));

	let y_scale = $derived(d3.scaleLinear([1, Math.max(maxRank, 2)], [0, innerHeight]));

	let years = $derived.by(() => {
		return d3.range(chartStartYear, chartLastYear + 1);
	});

	let line = $derived(
		d3
			.line<Point>()
			.x((p) => x_scale(p.year))
			.y((p) => y_scale(p.rank))
			.curve(d3.curveBumpX)
	);

	const colorSlot = new Map<string, number>(initialFeatured.map((f) => [f.name, f.slot]));

	// A pinned year window replaces the highlights with its movers until it is cleared.
	let pinnedWindow = $derived(cameraView && scrubState.dragStart === null ? scrubState.window : null);
	let moverResult = $derived(pinnedWindow ? movers(series, pinnedWindow[0], pinnedWindow[1]) : null);
	// Four distinct palette slots, so no two movers share a colour.
	const climberSlots = [0, 2];
	const fallerSlots = [1, 6];
	let moverList = $derived<(Mover & { color: string })[]>(moverResult
		? [
			...moverResult.climbers.map((m, i) => ({ ...m, color: highlightColors[climberSlots[i]] })),
			...moverResult.fallers.map((m, i) => ({ ...m, color: highlightColors[fallerSlots[i]] }))
		]
		: []);
	let moverColors = $derived(new Map(moverList.map((m) => [m.name, m.color])));
	let shown = $derived(pinnedWindow ? new Set(moverColors.keys()) : highlighted);

	// The shaded band: the drag in progress, or else the pinned window.
	let band = $derived(!cameraView
		? null
		: scrubState.dragStart !== null
			? yearWindow(scrubState.dragStart, scrubState.cursor ?? scrubState.dragStart)
			: scrubState.window);
	let cursorYear = $derived(cameraView ? scrubState.cursor : null);
	// Camera-view labels show each place's rank in the year under the hand.
	let labelYear = $derived(cursorYear ?? pinnedWindow?.[1] ?? chartLastYear);
	const rankIn = (s: Series, year: number) => s.points.find((p) => p.year === year)?.rank;

	const yearOptions = $derived(d3.range(chartStartYear, chartLastYear + 1));

	function setWindow(from: number, to: number) {
		cameraPanel?.cancelGesture();
		scrubState = { ...scrubState, dragStart: null, window: yearWindow(from, to) };
	}

	function handGesture(input: ScrubInput) {
		scrubState = scrub(scrubState, input, chartStartYear, chartLastYear);
	}

	function clearWindow() {
		cameraPanel?.cancelGesture();
		scrubState = { ...scrubState, dragStart: null, window: null };
	}

	let figure = $state<HTMLElement>();
	let openButton = $state<HTMLButtonElement>();
	let closeButton = $state<HTMLButtonElement>();
	let scrollBeforeCamera = 0;

	async function openCameraView() {
		scrollBeforeCamera = window.scrollY;
		tip = null;
		cameraView = true;
		await tick();
		figure?.showPopover();
		closeButton?.focus({ preventScroll: true });
	}

	async function closeCameraView() {
		figure?.hidePopover();
		cameraView = false;
		scrubState = initialScrub();
		tip = null;
		await tick();
		window.scrollTo({ top: scrollBeforeCamera, behavior: 'instant' });
		openButton?.focus({ preventScroll: true });
	}

	// The camera view is modal: lock page scrolling and make everything behind it inert.
	$effect(() => {
		if (!cameraView || !figure) return;
		const overflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		const background: { element: HTMLElement; inert: boolean }[] = [];
		let ancestor: HTMLElement = figure;
		while (ancestor.parentElement && ancestor !== document.body) {
			for (const sibling of ancestor.parentElement.children) {
				if (sibling === ancestor || !(sibling instanceof HTMLElement)) continue;
				background.push({ element: sibling, inert: sibling.inert });
				sibling.inert = true;
			}
			ancestor = ancestor.parentElement;
		}
		return () => {
			document.documentElement.style.overflow = overflow;
			for (const { element, inert } of background) element.inert = inert;
		};
	});

	function cameraViewKey(event: KeyboardEvent) {
		if (!cameraView || event.defaultPrevented) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			void closeCameraView();
		}
		if (event.key !== 'Tab' || !figure) return;
		const items = [...figure.querySelectorAll<HTMLElement>('button, select, input, [tabindex="0"]')]
			.filter((item) => !item.hasAttribute('disabled') && item.getBoundingClientRect().height > 0);
		const first = items[0], last = items.at(-1);
		if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
		else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
	}

	let colorFull = $derived(!pinnedWindow && highlighted.size >= highlightColors.length);

	function toggle(name: string) {
		if (linked) {
			onCountryToggle?.(name);
			return;
		}
		// Highlights are hidden while a window is pinned, so they cannot change then.
		if (pinnedWindow) return;
		const next = new Set(highlighted);
		if (next.has(name)) {
			next.delete(name);
			colorSlot.delete(name);
		} else {
			if (next.size >= highlightColors.length) return;
			const taken = new Set(colorSlot.values());
			colorSlot.set(
				name,
				highlightColors.findIndex((_, i) => !taken.has(i))
			);
			next.add(name);
		}
		ownHighlighted = next;
	}

	async function toggleByKey(e: KeyboardEvent, name: string) {
		if (e.key === 'Escape') {
			if (tip && !cameraView) e.preventDefault();
			tip = null;
			onCountryHover?.(null);
			return;
		}
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		const el = e.currentTarget as SVGElement; 
		toggle(name);
		await tick();
		el.focus();
	}

	function colorOf(name: string) {
		if (pinnedWindow) return moverColors.get(name) ?? greyLine;
		const slot = linked ? 0 : colorSlot.get(name);
		return highlighted.has(name) ? highlightColors[slot ?? 0] : greyLine;
	}

	let ordered = $derived(
		[...series].sort((a, b) => Number(shown.has(a.name)) - Number(shown.has(b.name)))
	);

	let stage = $state<HTMLDivElement>();
	let chartSvg = $state<SVGSVGElement>();

	// Linked charts and the camera view fit the entire rank range inside the measured
	// panel. Measuring the SVG after layout keeps its units in CSS pixels, labels included.
	$effect(() => {
		if (!fit || !chartSvg) return;
		const element = chartSvg;
		const measure = () => {
			const box = element.getBoundingClientRect();
			if (box.width > 0 && box.height > 0) {
				stageWidth = box.width;
				stageHeight = box.height;
			}
		};
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		measure();
		return () => observer.disconnect();
	});

	let tip = $state<{
		x: number;
		y: number;
		name: string;
		year: number | null;
		flipX: boolean;
		flipY: boolean;
	} | null>(null);

	function showTip(e: PointerEvent, name: string) {
		onCountryHover?.(name);
		if (!stage) return;
		const [x, y] = d3.pointer(e, stage); 
		placeTip(x, y, name, yearAtPointer(e, name) ?? null);
	}

	function yearAtPointer(e: PointerEvent, name: string) {
		const svg = stage?.querySelector('svg');
		const s = series.find((d) => d.name === name);
		if (!svg || !s) return undefined;
		const [svgX] = d3.pointer(e, svg);
		const pointerYear = x_scale.invert(svgX - margin.left);
		return d3.least(s.points, (p) => Math.abs(p.year - pointerYear))?.year;
	}

	function placeTip(x: number, y: number, name: string, year: number | null = null) {
		if (!stage) return;
		tip = {
			x,
			y,
			name,
			year,
			flipX: x > stage.clientWidth * 0.55,
			flipY: y > stage.clientHeight * 0.6
		};
	}

	function showTipOnFocus(e: FocusEvent, name: string) {
		const el = e.currentTarget as SVGGElement;
		const path = el.querySelector('path');
		if (!stage || !path || !el.matches(':focus-visible')) return;
		onCountryHover?.(name);
		const end = path.getPointAtLength(path.getTotalLength());
		const screen = new DOMPoint(end.x, end.y).matrixTransform(path.getScreenCTM() ?? undefined);
		const box = stage.getBoundingClientRect();
		const x = screen.x - box.left, y = screen.y - box.top;
		placeTip(
			linked ? Math.max(20, Math.min(stage.clientWidth - 20, x)) : x,
			linked ? Math.max(20, Math.min(stage.clientHeight - 20, y)) : y,
			name
		);
	}

	function hideTip(name: string) {
		if (tip?.name === name) tip = null;
		onCountryHover?.(null);
	}

	let hoveredName = $derived(linked?.hoveredCountry ?? tip?.name ?? null);

	let hoverSeries = $derived(
		hoveredName && !shown.has(hoveredName)
			? series.find((s) => s.name === hoveredName)
			: undefined
	);

	const handlersFor = (name: string) => ({
		onclick: () => toggle(name),
		onpointerenter: (e: PointerEvent) => showTip(e, name),
		onpointermove: (e: PointerEvent) => showTip(e, name),
		onpointerleave: () => hideTip(name)
	});

	// A filter/window change closes stale local tooltip content. Remote hover only
	// changes the emphasis; it does not create a tooltip in this chart.
	$effect(() => {
		chartStartYear;
		chartLastYear;
		shownRegion;
		if (untrack(() => !!linked)) tip = null;
	});

	const money = d3.format('$.2f');
	const localFmt = d3.format(',.2f');

	function changeText(change: number, since: number) {
		if (change === 0) return `No change since ${since}`;
		const n = Math.abs(change);
		return `${change > 0 ? 'Up' : 'Down'} ${n} ${n === 1 ? 'place' : 'places'} since ${since}`;
	}

	function describe(s: Series, targetYear?: number, exactYear = false) {
		const first = s.points[0];
		const last = s.points[s.points.length - 1];
		const point =
			targetYear === undefined
				? last
				: exactYear
					? s.points.find((p) => p.year === targetYear)
					: d3.least(s.points, (p) => Math.abs(p.year - targetYear));
		const baseline = s.points.find((p) => p.year === chartStartYear) ?? first;
		const row = point ? rowIndex.get(s.name)?.get(point.year) : undefined;
		if (!point || !baseline || !last || !row) return null;
		return {
			name: s.name,
			rank: point.rank,
			total: countByYear.get(point.year) ?? 0,
			year: point.year,
			price: row.dollar_price,
			change: baseline.rank - point.rank,
			since: chartStartYear,
			local: row.local_price,
			currency: row.currency_code,
			region: row.region,
			noDataAfter: last.year < chartLastYear ? 'No data after ' + last.year : null
		};
	}

	let tipInfo = $derived.by(() => {
		const s = series.find((d) => d.name === tip?.name);
		return s ? describe(s, tip?.year ?? (cameraView ? labelYear : undefined), cameraView) : null;
	});

	let tableRows = $derived(
		series.flatMap((s) => describe(s) ?? []).sort((a, b) => b.year - a.year || a.rank - b.rank)
	);
</script>

<svelte:window onkeydown={cameraViewKey} />

<figure
	bind:this={figure}
	class="bump-frame"
	class:linked={!!linked}
	class:camera={cameraView}
	class:pinned={!!pinnedWindow}
	popover={cameraView ? 'manual' : undefined}
	role={cameraView ? 'dialog' : undefined}
	aria-modal={cameraView ? 'true' : undefined}
	aria-labelledby={titleId}
	style:--linked-label-size="{linkedLabelSize}px"
>
	<figcaption class="bump-head">
		<div class="bump-titles">
			<p class="bump-overline">PRICE RANKINGS · {chartStartYear}–{chartLastYear}</p>
			<h3 id={titleId}>{linked ? 'Big Mac price rank, year by year' : 'Where each Big Mac ranks, year by year'}</h3>
		</div>

		{#if !linked}
		<div class="bump-controls">
			<div class="bump-control">
				<label for={regionId}>Region</label>
				<select id={regionId} bind:value={selectedRegion} onchange={() => (tip = null)}>
					{#each regions as region (region)}
						<option value={region}>{region}</option>
					{/each}
				</select>
			</div>
			{#if cameraView}
				<div class="bump-control year">
					<label for="{instanceId}-from">From</label>
					<select
						id="{instanceId}-from"
						class="from-year"
						value={scrubState.window?.[0] ?? ''}
						onchange={(e) => setWindow(Number(e.currentTarget.value), scrubState.window?.[1] ?? chartLastYear)}
					>
						<option value="" disabled>—</option>
						{#each yearOptions as year (year)}<option value={year}>{year}</option>{/each}
					</select>
				</div>
				<div class="bump-control year">
					<label for="{instanceId}-to">To</label>
					<select
						id="{instanceId}-to"
						class="to-year"
						value={scrubState.window?.[1] ?? ''}
						onchange={(e) => setWindow(scrubState.window?.[0] ?? chartStartYear, Number(e.currentTarget.value))}
					>
						<option value="" disabled>—</option>
						{#each yearOptions as year (year)}<option value={year}>{year}</option>{/each}
					</select>
				</div>
				<button type="button" class="bump-button clear-window" disabled={!scrubState.window} onclick={clearWindow}>Clear</button>
				<button type="button" class="bump-button close-camera" bind:this={closeButton} onclick={closeCameraView}>Close</button>
			{:else}
				<button type="button" class="bump-button primary open-camera" bind:this={openButton} onclick={openCameraView}>Use hand controls</button>
			{/if}
		</div>
		{/if}
	</figcaption>

	<div class="bump-stage" bind:this={stage}>
		<div class="bump-scroll">
			<div class="bump-plot">
				<svg
					bind:this={chartSvg}
					viewBox="0 0 {width} {height}"
					role="group"
					aria-label="Bump chart of Big Mac price rank by year, 1 is most expensive"
				>
					<g transform="translate({margin.left},{margin.top})">
						<g class="grid" aria-hidden="true">
							{#each years as year (year)}
								<line x1={x_scale(year)} x2={x_scale(year)} y1={-8} y2={innerHeight + 8} />
								{#if linked ? year === chartStartYear || year === chartLastYear || (year % 5 === 0 && year - chartStartYear >= 3 && chartLastYear - year >= 3) : year % 2 === 0}
									<text class="year-label" x={x_scale(year)} y={-16} text-anchor="middle">{year}</text>
								{/if}
							{/each}
						</g>

						{#if band}
							<rect
								class="window-band"
								data-from={band[0]}
								data-to={band[1]}
								x={x_scale(band[0])}
								y={-8}
								width={x_scale(band[1]) - x_scale(band[0])}
								height={innerHeight + 16}
							/>
						{/if}
						{#if pinnedWindow}
							<clipPath id="{instanceId}-window-clip">
								<rect
									x={x_scale(pinnedWindow[0])}
									y={-10}
									width={x_scale(pinnedWindow[1]) - x_scale(pinnedWindow[0])}
									height={innerHeight + 20}
								/>
							</clipPath>
						{/if}

						{#each ordered as s (s.name)}
							{@const d = line(s.points) ?? ''}
							{@const first = s.points[0]}
							{@const last = s.points[s.points.length - 1]}
							{@const on = shown.has(s.name)}
							{@const info = describe(s, cameraView ? labelYear : undefined, cameraView)}
							<g
								class="country"
								class:on
								class:hovered={hoveredName === s.name}
								data-country={s.name}
								role="button"
								tabindex="0"
								aria-pressed={highlighted.has(s.name)}
								aria-label={info
									? `${s.name}, rank ${info.rank} of ${info.total} in ${info.year}`
									: cameraView ? `${s.name}, no data in ${labelYear}` : s.name}
								aria-describedby={tip?.name === s.name ? tooltipId : undefined}
								{...handlersFor(s.name)}
								onkeydown={(e) => toggleByKey(e, s.name)}
								onfocus={(e) => showTipOnFocus(e, s.name)}
								onblur={() => hideTip(s.name)}
							>
								<path class="hit" {d} />
								{#if on && pinnedWindow}
									<!-- Faint over all years, full colour inside the pinned window. -->
									{@const clip = `url(#${instanceId}-window-clip)`}
									<path class="line outside" {d} stroke={colorOf(s.name)} />
									<path class="casing" {d} clip-path={clip} />
									<path class="line" {d} stroke={colorOf(s.name)} clip-path={clip} />
									{#each pinnedWindow as year (year)}
										<circle class="dot" cx={x_scale(year)} cy={y_scale(rankIn(s, year) ?? 1)} r="4.5" fill={colorOf(s.name)} />
									{/each}
								{:else if on}
									<path class="casing" {d} />
									<path class="line" {d} stroke={colorOf(s.name)} />
									<circle
										class="dot"
										cx={x_scale(first.year)}
										cy={y_scale(first.rank)}
										r="4.5"
										fill={colorOf(s.name)}
									/>
									<circle
										class="dot"
										cx={x_scale(last.year)}
										cy={y_scale(last.rank)}
										r="4.5"
										fill={colorOf(s.name)}
									/>
								{:else}
									<path class="line" {d} stroke={greyLine} />
									{#if last.year < chartLastYear}
										<circle
											class="dot"
											cx={x_scale(last.year)}
											cy={y_scale(last.rank)}
											r="3.5"
											fill={greyLine}
										/>
									{/if}
									{#if first.year > x_scale.domain()[0]}
										<circle
											class="dot"
											cx={x_scale(first.year)}
											cy={y_scale(first.rank)}
											r="3.5"
											fill={greyLine}
										/>
									{/if}
								{/if}
							</g>
						{/each}

						{#if hoverSeries}
							<path class="hover-line" d={line(hoverSeries.points) ?? ''} />
						{/if}

						{#if cursorYear !== null}
							<g class="cursor" data-year={cursorYear} aria-hidden="true">
								<line x1={x_scale(cursorYear)} x2={x_scale(cursorYear)} y1={-12} y2={innerHeight + 8} />
								{#each series as s (s.name)}
									{@const rank = rankIn(s, cursorYear)}
									{#if rank !== undefined && shown.has(s.name)}
										<circle class="dot" cx={x_scale(cursorYear)} cy={y_scale(rank)} r="5.5" fill={colorOf(s.name)} />
									{/if}
								{/each}
								<rect x={x_scale(cursorYear) - 21} y={-30} width="42" height="18" rx="5" />
								<text x={x_scale(cursorYear)} y={-17} text-anchor="middle">{cursorYear}</text>
							</g>
						{/if}

						{#if cameraView}
						<g class="labels ranked" data-year={labelYear} aria-hidden="true">
							<text class="rank-head" x={innerWidth + 22} y={-16}>Rank in {labelYear}</text>
							<!-- Stable order, so each label's node persists and can slide to its new rank. -->
							{#each series as s (s.name)}
								{@const rank = rankIn(s, labelYear)}
								{#if rank !== undefined}
									<text
										class="label"
										class:strong={shown.has(s.name) || hoveredName === s.name}
										{...handlersFor(s.name)}
										style:transform="translate({innerWidth + 8}px, {y_scale(rank)}px)"
										dy="0.35em">{rank}. {s.name}</text
									>
								{/if}
							{/each}
						</g>
						{:else}
						<g class="labels" aria-hidden="true">
							{#each ordered as s (s.name)}
								{@const first = s.points[0]}
								{@const last = s.points[s.points.length - 1]}
								{@const lateStart = first.year > x_scale.domain()[0]}
								{@const strong = highlighted.has(s.name) || hoveredName === s.name}
								{#if !lateStart || strong}
									<text
										class="label"
										class:strong
										{...handlersFor(s.name)}
										x={x_scale(first.year) - (lateStart ? 8 : 13)}
										y={y_scale(first.rank)}
										dy="0.35em"
										text-anchor="end">{linked ? first.rank : s.name}</text
									>
								{/if}
								<text
									class="label"
									class:strong
									{...handlersFor(s.name)}
									x={x_scale(last.year) + 8}
									y={y_scale(last.rank)}
									dy="0.35em"
									text-anchor="start">{s.name}</text
								>
							{/each}
						</g>
						{/if}
					</g>
				</svg>
			</div>
		</div>

		{#if tip && (tipInfo || cameraView)}
			<div
				class="tooltip"
				id={tooltipId}
				role="tooltip"
				class:flip-x={tip.flipX}
				class:flip-y={tip.flipY}
				style:left="{tip.x}px"
				style:top="{tip.y}px"
			>
				<p class="tip-name">
					<span class="tip-key" style:background={colorOf(tip.name)}></span>
					{tip.name}
				</p>
				{#if tipInfo}
				<p class="tip-rank">
					<strong>Rank {tipInfo.rank} of {tipInfo.total} in {tipInfo.year}</strong>
				</p>
				<p>{changeText(tipInfo.change, tipInfo.since)}</p>
				<p>US$ {localFmt(tipInfo.price)}</p>
				<p>{localFmt(tipInfo.local)} {tipInfo.currency}</p>
				{#if tipInfo.noDataAfter}
					<p>{tipInfo.noDataAfter}</p>
				{/if}
				<p class="tip-region">{tipInfo.region}</p>
				{:else}
					<p>No data in {tip.year ?? labelYear}.</p>
				{/if}
			</div>
		{/if}
	</div>

	{#if cameraView}
		<aside class="camera-side" aria-label="Camera and year window">
			<BumpCameraPanel bind:this={cameraPanel} startYear={chartStartYear} endYear={chartLastYear} onGesture={handGesture} />
			<div class="mover-panel" role="status" aria-live="polite">
				{#if pinnedWindow}
					<p class="mover-title">{pinnedWindow[0]} → {pinnedWindow[1]}</p>
					{#each [['▲', 'Biggest climbers', moverList.filter((m) => m.change > 0)], ['▼', 'Biggest fallers', moverList.filter((m) => m.change < 0)]] as const as [arrow, heading, list] (heading)}
						<p class="mover-heading">{heading}</p>
						{#if list.length}
							<ul>
								{#each list as m (m.name)}
									<li data-mover={m.name} data-change={m.change}>
										<span class="mover-key" style:background={m.color}></span>
										<b>{arrow} {Math.abs(m.change)}</b>
										<span>{m.name} <small>{ordinal(m.from)} → {ordinal(m.to)}{m.tied ? ` · +${m.tied} tied` : ''}</small></span>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="mover-none">None in this window.</p>
						{/if}
					{/each}
				{:else if scrubState.dragStart !== null}
					<p class="mover-title">{scrubState.dragStart} → {scrubState.cursor ?? '…'}</p>
					<p class="mover-none">Release to see who moved most.</p>
				{:else}
					<p class="mover-title">No window yet</p>
					<p class="mover-none">Pinch at one year and drag to another, or use From and To.</p>
				{/if}
			</div>
		</aside>
	{/if}

	<div class="bump-foot">
		{#if cameraView}
		<p>Rank 1 is most expensive in US dollars. Change compares only the two end years of the window. Press Esc or Close to return.</p>
		{:else if linked}
		<p>
			Rank 1 is most expensive. Full {shownRegion === 'All' ? 'world' : shownRegion} reference,
			including excluded countries.
		</p>
		<p class="bump-instructions">Hover for rank and price. Click a line or name to select; click again to clear.</p>
		{:else}
		<p>
			Ranked by US-dollar price (local price ÷ exchange rate); 1 is the most expensive. A dot at a
			line's end marks its last available year when data stop before {chartLastYear}.
		</p>
		<p class="bump-instructions">
			Hover a line to see that year’s rank and price; click a line or name to highlight it (up to 8);
			use Region to filter.
		</p>
		{/if}
		{#if colorFull}
			<p>All {highlightColors.length} highlight colors are in use. Click a highlighted line to free one.</p>
		{/if}
	</div>

	{#if !linked && !cameraView}
	<details class="bump-table">
		<summary>View the latest ranks as a table</summary>
		<div class="table-scroll">
			<table
				aria-label="Latest Big Mac price rank per country, {selectedRegion === 'All'
					? 'all regions'
					: selectedRegion}"
			>
				<thead>
					<tr>
						<th scope="col">Rank</th>
						<th scope="col">Country</th>
						<th scope="col">Year</th>
						<th scope="col">Data note</th>
						<th scope="col">US$ price</th>
						<th scope="col">Local price</th>
						<th scope="col">Rank change</th>
						<th scope="col">Region</th>
					</tr>
				</thead>
				<tbody>
					{#each tableRows as r (r.name)}
						<tr>
							<td>{r.rank}</td>
							<th scope="row">{r.name}</th>
							<td>{r.year}</td>
							<td>{r.noDataAfter ?? ''}</td>
							<td>{money(r.price)}</td>
							<td>{localFmt(r.local)} {r.currency}</td>
							<td>{changeText(r.change, r.since)}</td>
							<td>{r.region}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
	{/if}
</figure>

<style>
	.bump-frame {
		--paper: #fffdf8;
		--rule: #efe9dc;
		--grey-hover: #5f5b51;
		position: relative;
		z-index: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-width: 0;
		margin: 0;
		padding: 12px;
		border-radius: 18px;
		background-color: #684332;
		background-image:
			radial-gradient(circle at 6px 7px, #9a7253 0 1.3px, transparent 1.8px),
			radial-gradient(circle at 15px 15px, #8b6549 0 1px, transparent 1.7px);
		background-size: 21px 19px;
		box-shadow: 0 7px 0 rgb(80 53 31 / 16%), 0 10px 20px rgb(70 51 30 / 8%);
	}

	.bump-frame.linked {
		height: var(--linked-panel-height, 520px);
		box-sizing: border-box;
		grid-template-rows: auto minmax(0, 1fr) auto;
		padding: 8px;
		border-radius: 15px;
		box-shadow: none;
	}

	.linked .bump-head {
		box-sizing: border-box;
		align-items: start;
		padding: 10px 12px 6px;
	}

	.linked .bump-stage {
		min-height: 0;
	}

	.linked .bump-scroll {
		height: 100%;
		box-sizing: border-box;
		overflow: hidden;
	}

	.linked .bump-plot {
		height: 100%;
		box-sizing: border-box;
		min-width: 0;
		padding: 0 6px;
	}

	.linked svg {
		height: 100%;
	}

	.linked .label {
		font-size: var(--linked-label-size, 10px);
		stroke-width: 2px;
	}

	.linked .hit { stroke-width: 8; }

	.linked .bump-foot {
		padding: 8px 12px;
		font-size: .68rem;
		line-height: 1.35;
		border-radius: 0 0 10px 10px;
	}

	.linked .bump-foot p + p {
		margin-top: 4px;
	}

	.linked .tooltip {
		max-width: min(15rem, calc(100% - 28px));
	}

	.country.hovered .line {
		stroke-width: 3.6;
	}

	.bump-head,
	.bump-scroll,
	.bump-foot,
	.bump-table {
		background: var(--paper);
		border: 1px solid var(--rule);
	}

	.bump-head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 16px;
		padding: 20px 22px 12px;
		border-bottom: 0;
		border-radius: 10px 10px 0 0;
	}

	.bump-overline {
		margin: 0 0 5px;
		color: var(--text-muted);
		font-size: 0.65rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		line-height: 1.4;
	}

	.bump-head h3 {
		margin: 0;
		color: #392b23;
		font-size: 1.05rem;
		line-height: 1.25;
	}

	.bump-control {
		display: grid;
		gap: 5px;
	}

	.bump-control label {
		color: var(--text-muted);
		font-size: 0.62rem;
		font-weight: 800;
		letter-spacing: 0.07em;
		text-transform: uppercase;
	}

	.bump-control select {
		min-width: 11rem;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--control-border);
		border-radius: 8px;
		background-color: var(--paper);
		color: #363d35;
		font: inherit;
		font-size: 0.78rem;
		cursor: pointer;
	}

	.bump-control select:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	.bump-stage {
		position: relative;
		min-width: 0;
	}

	.bump-scroll {
		overflow-x: auto;
		border-top: 0;
		border-bottom: 0;
	}

	.bump-plot {
		min-width: 540px;
		padding: 0 12px;
	}

	svg {
		display: block;
		width: 100%;
		height: auto;
	}

	.grid line {
		stroke: var(--chart-grid);
		stroke-width: 1;
	}

	.year-label {
		fill: var(--text-muted);
		font-size: 10.5px;
		font-variant-numeric: tabular-nums;
	}

	.country {
		cursor: pointer;
		outline: none;
	}

	.hit {
		fill: none;
		stroke: transparent;
		stroke-width: 12;
		stroke-linecap: round;
		pointer-events: stroke;
	}

	.country:focus-visible .hit {
		stroke: #392b23;
		stroke-opacity: 0.18;
	}

	.line {
		fill: none;
		stroke-width: 1.6;
		stroke-linecap: round;
		pointer-events: none;
		transition: stroke 0.15s;
	}

	.country.on .line {
		stroke-width: 3.6;
	}

	.casing {
		fill: none;
		stroke: var(--paper);
		stroke-width: 7;
		stroke-linecap: round;
		pointer-events: none;
	}

	.dot {
		stroke: var(--paper);
		stroke-width: 2;
		pointer-events: none;
	}

	.hover-line {
		fill: none;
		stroke: var(--grey-hover);
		stroke-width: 2.6;
		stroke-linecap: round;
		pointer-events: none;
	}

	.label {
		fill: var(--text-muted);
		font-size: 11.5px;
		cursor: pointer;
		paint-order: stroke;
		stroke: var(--paper);
		stroke-width: 3px;
		stroke-linejoin: round;
	}

	.label.strong {
		fill: var(--ink);
		font-weight: 700;
	}

	.tooltip {
		position: absolute;
		z-index: 2;
		width: max-content;
		max-width: 15rem;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--paper);
		box-shadow: 0 6px 18px rgb(57 43 35 / 18%);
		color: var(--ink);
		font-size: 0.74rem;
		line-height: 1.45;
		pointer-events: none;
		transform: translate(14px, 14px); 
	}

	.tooltip.flip-x {
		transform: translate(calc(-100% - 14px), 14px);
	}

	.tooltip.flip-y {
		transform: translate(14px, calc(-100% - 14px));
	}

	.tooltip.flip-x.flip-y {
		transform: translate(calc(-100% - 14px), calc(-100% - 14px));
	}

	.tooltip p {
		margin: 0;
	}

	.tip-name {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-bottom: 3px !important;
		font-size: 0.82rem;
		font-weight: 800;
	}

	.tip-key {
		flex: 0 0 auto;
		width: 14px;
		height: 3px;
		border-radius: 2px;
	}

	.tip-rank strong {
		font-size: 0.8rem;
	}

	.tip-region {
		margin-top: 3px !important;
		color: var(--text-muted);
	}

	.bump-foot {
		padding: 8px 22px 14px;
		border-top: 0;
		color: var(--text-muted);
		font-size: 0.72rem;
		line-height: 1.45;
	}

	.bump-foot p {
		max-width: 40rem;
		margin: 0;
	}

	.bump-table {
		padding: 0 22px 14px;
		border-top: 0;
		border-radius: 0 0 10px 10px;
		color: var(--text-muted);
		font-size: 0.72rem;
	}

	.bump-table summary {
		padding: 4px 0 8px;
		color: #363d35;
		font-weight: 700;
		text-align: center;
		list-style-position: inside;
		cursor: pointer;
	}

	.bump-table summary:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	.table-scroll {
		max-height: 18rem;
		overflow: auto;
	}

	.bump-table table {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}

	.bump-table th,
	.bump-table td {
		padding: 6px 10px;
		border-bottom: 1px solid var(--rule);
		text-align: center;
		white-space: nowrap;
	}

	.bump-table thead th {
		position: sticky;
		top: 0;
		background: var(--paper);
		color: #363d35;
	}

	.bump-table thead th:nth-child(2),
	.bump-table tbody th {
		color: #363d35;
		text-align: left;
	}

	@media (max-width: 650px) {
		.bump-frame {
			padding: 8px;
			border-radius: 15px;
		}

		.bump-head {
			padding: 14px 12px 10px;
		}

		.bump-plot {
			padding: 0 6px;
		}

		.bump-foot {
			padding: 8px 12px 12px;
		}

		.bump-table {
			padding: 0 12px 12px;
		}
	}

	.bump-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 10px;
	}

	.bump-control.year select {
		min-width: 5.5rem;
	}

	.bump-button {
		min-height: 36px;
		padding: 7px 12px;
		border: 1px solid var(--control-border);
		border-radius: 8px;
		background: var(--paper);
		color: #392b23;
		font: inherit;
		font-size: 0.75rem;
		cursor: pointer;
	}

	.bump-button.primary {
		background: #12664f;
		border-color: #12664f;
		color: white;
		font-weight: 700;
	}

	.bump-button:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.bump-button:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	/* Camera view: the whole chart and the side panel fit one laptop screen. */
	.bump-frame.camera {
		position: fixed;
		inset: 0.75rem;
		width: calc(100vw - 1.5rem);
		height: calc(100dvh - 1.5rem);
		max-width: none;
		max-height: none;
		margin: 0;
		box-sizing: border-box;
		grid-template-columns: minmax(0, 1fr) 19rem;
		grid-template-rows: auto minmax(0, 1fr) auto;
		border: 0;
		overflow: auto;
	}

	.bump-frame.camera::backdrop {
		background: rgb(24 28 22 / 72%);
	}

	.camera .bump-head {
		grid-column: 1 / -1;
		padding: 10px 16px 8px;
	}

	.camera .bump-stage {
		grid-column: 1;
		min-height: 0;
	}

	.camera .bump-scroll {
		height: 100%;
		box-sizing: border-box;
		overflow: hidden;
	}

	.camera .bump-plot {
		height: 100%;
		min-width: 0;
		padding: 0 8px;
	}

	.camera .bump-plot svg {
		height: 100%;
	}

	.camera .label {
		font-size: var(--linked-label-size, 10px);
		stroke-width: 2px;
	}

	.camera .hit {
		stroke-width: 8;
	}

	.camera .bump-foot {
		grid-column: 1 / -1;
		padding: 6px 16px 8px;
		border-radius: 0 0 10px 10px;
	}

	.camera .bump-foot p {
		max-width: none;
	}

	.camera .tooltip {
		max-width: min(15rem, calc(100% - 28px));
	}

	.camera-side {
		grid-column: 2;
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-height: 0;
		overflow: auto;
		padding: 10px 12px;
		background: var(--paper);
		border: 1px solid var(--rule);
	}

	.mover-panel p {
		margin: 0;
	}

	.mover-title {
		color: #392b23;
		font-size: 1.05rem;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}

	.mover-panel .mover-heading {
		margin-top: 10px;
		color: var(--text-muted);
		font-size: 0.62rem;
		font-weight: 800;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}

	.mover-none {
		color: var(--text-muted);
		font-size: 0.75rem;
		line-height: 1.45;
	}

	.mover-panel ul {
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
	}

	.mover-panel li {
		display: grid;
		grid-template-columns: 14px 3.2rem minmax(0, 1fr);
		align-items: baseline;
		gap: 6px;
		padding: 3px 0;
		color: #392b23;
		font-size: 0.8rem;
	}

	.mover-key {
		width: 14px;
		height: 4px;
		border-radius: 2px;
		align-self: center;
	}

	.mover-panel small {
		display: block;
		color: var(--text-muted);
		font-size: 0.68rem;
	}

	.window-band {
		fill: rgb(230 177 74 / 20%);
		pointer-events: none;
	}

	.line.outside {
		opacity: 0.25;
	}

	.pinned .country:not(.on) .line,
	.pinned .country:not(.on) .dot {
		opacity: 0.25;
	}

	.country.on .line.outside {
		stroke-width: 2.4;
	}

	.cursor {
		pointer-events: none;
	}

	.cursor line {
		stroke: #392b23;
		stroke-width: 1.5;
	}

	.cursor rect {
		fill: #392b23;
	}

	.cursor text {
		fill: #fffdf8;
		font-size: 11px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}

	.rank-head {
		fill: var(--text-muted);
		font-size: 10px;
		font-weight: 800;
	}

	.ranked .label {
		transition: transform 0.15s ease;
	}

	@media (max-width: 900px) {
		.bump-frame.camera {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto minmax(24rem, 1fr) auto auto;
		}

		.camera .bump-stage,
		.camera-side {
			grid-column: 1;
		}
	}

	/* The camera view is built for a laptop screen; do not offer it on phones. */
	@media (max-width: 719.98px), (max-height: 560px) {
		.open-camera {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.line,
		.ranked .label {
			transition: none;
		}
	}
</style>
