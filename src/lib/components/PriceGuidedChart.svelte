<!--
	PriceGuidedChart.svelte: the compact, non-interactive bump chart that sits beside the price
	story. Every place keeps its global rank (region All); the step decides which lines are dimmed,
	which featured lines are drawn in colour, and which annotations show. The interactive chart
	(BumpChart) follows the story.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { base } from '$app/paths';
	import * as d3 from 'd3';
	import type { Point, Row } from '$lib/bumpData';
	import { addDollarPrice, inWindow, loadRows, rankByYear, toSeries } from '$lib/bumpData';
	import {
		ANNOTATIONS,
		ANNOTATION_MS,
		ANNOTATION_STAGGER_MS,
		DIM_MS,
		DRAW_MS,
		EXIT_MS,
		FEATURED,
		HIGHLIGHT_COLORS,
		LABEL_MS,
		PRICE_END,
		PRICE_START,
		RANK_ROWS,
		STEP_VIEWS,
		dodge,
		ordinal,
		planTransition,
		type PriceStepNumber,
		type StepView
	} from '$lib/priceStory';

	type Props = {
		/** Active story step. */
		step: PriceStepNumber;
	};

	let { step }: Props = $props();

	const labelGap = 12;
	const yearTicks = d3.range(PRICE_START, PRICE_END + 1, 4);

	let rows = $state<Row[]>([]);
	let loadError = $state(false);
	let plotWidth = $state(0);
	let plotHeight = $state(0);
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
			rows = inWindow(await loadRows(base + '/data/bigmac_clean.csv'), PRICE_START, PRICE_END);
		} catch (error) {
			console.error('Could not load bigmac_clean.csv', error);
			loadError = true;
		}
	});

	// Region is always All, so every rank is the global rank.
	let series = $derived(toSeries(rankByYear(addDollarPrice(rows))));
	let byName = $derived(new Map(series.map((s) => [s.name, s])));

	// The SVG uses one unit per CSS pixel, so text stays the same size at every chart size.
	let width = $derived(plotWidth || 720);
	let height = $derived(plotHeight || 492);
	let narrow = $derived(width < 480);
	// Small plots: annotations shrink to one-line boxes in a top corner, clear of the featured lines.
	let compact = $derived(width < 560 || height < 400);
	let margin = $derived({ top: 24, right: narrow ? 100 : 116, bottom: 10, left: narrow ? 34 : 48 });
	let x = $derived(d3.scaleLinear([PRICE_START, PRICE_END], [margin.left, width - margin.right]));
	let y = $derived(d3.scaleLinear([1, RANK_ROWS], [margin.top, height - margin.bottom]));
	let line = $derived(
		d3
			.line<Point>()
			.x((p) => x(p.year))
			.y((p) => y(p.rank))
			.curve(d3.curveBumpX)
	);

	let view = $derived(STEP_VIEWS[step]);

	// Plan each change so one thing moves at a time, even when the reader skips steps.
	// `previousView` is the view of the last plan, as in AffordabilityMap.
	let previousView: StepView | null = null;
	let plan = $derived.by(() => {
		const next = view;
		const result = planTransition(previousView, next, reducedMotion);
		previousView = next;
		return result;
	});

	let exitMs = $derived(reducedMotion ? 0 : EXIT_MS);
	let dimMs = $derived(reducedMotion ? 0 : DIM_MS);
	let drawMs = $derived(reducedMotion ? 0 : DRAW_MS);
	let labelMs = $derived(reducedMotion ? 0 : LABEL_MS);
	let annotationMs = $derived(reducedMotion ? 0 : ANNOTATION_MS);

	const colorOf = (name: string) =>
		HIGHLIGHT_COLORS[FEATURED.find((f) => f.name === name)?.slot ?? 0];

	function rankAt(name: string, year: number): number | undefined {
		return byName.get(name)?.points.find((p) => p.year === year)?.rank;
	}

	// Endpoint labels for the featured lines; each side is spread so close ranks never collide.
	let labels = $derived.by(() => {
		const items = view.featured.flatMap((name) => {
			const s = byName.get(name);
			if (!s || s.points.length === 0) return [];
			return [{ name, first: s.points[0], last: s.points[s.points.length - 1] }];
		});
		const startYs = dodge(items.map((item) => y(item.first.rank)), labelGap);
		const endYs = dodge(items.map((item) => y(item.last.rank)), labelGap);
		return items.map((item, index) => ({
			name: item.name,
			color: colorOf(item.name),
			start: { x: x(item.first.year), y: y(item.first.rank), labelY: startYs[index], rank: item.first.rank },
			end: { x: x(item.last.year), y: y(item.last.rank), labelY: endYs[index], rank: item.last.rank }
		}));
	});

	const cornerLeft = (corner: 'top-left' | 'top-right', dx: number) =>
		(corner === 'top-left' ? margin.left : width - margin.right) + dx;

	// Annotations: HTML boxes placed in pixels over the SVG. Small plots use the one-line
	// compact boxes in the top band instead.
	let annotations = $derived(
		view.annotations.flatMap((id, index) => {
			const annotation = ANNOTATIONS[id];
			const { anchor, compact: short } = annotation;
			const base = {
				id,
				delay: reducedMotion ? 0 : plan.annotationDelay + index * ANNOTATION_STAGGER_MS
			};
			if (compact && short) {
				const end = short.corner === 'top-right';
				return [
					{
						...base,
						title: undefined,
						lines: [short.text],
						left: cornerLeft(short.corner, end ? -8 : 8),
						top: margin.top + 3 + short.row * 22,
						point: false,
						short: true,
						end
					}
				];
			}
			const shared = { ...base, title: annotation.title, lines: annotation.lines, short: false, end: annotation.align === 'end' };
			if ('corner' in anchor) {
				return [
					{ ...shared, left: cornerLeft(anchor.corner, annotation.dx), top: margin.top + annotation.dy, point: false }
				];
			}
			const rank = rankAt(anchor.name, anchor.year);
			if (rank === undefined) return [];
			return [
				{ ...shared, left: x(anchor.year) + annotation.dx, top: y(rank) + annotation.dy, point: true }
			];
		})
	);
</script>

<figure class="guided-frame" aria-labelledby="price-guided-title">
	<figcaption class="guided-head">
		<p class="guided-overline">PRICE RANKINGS · {PRICE_START}–{PRICE_END}</p>
		<h3 id="price-guided-title">Big Mac price rank by year</h3>
		<p class="guided-key">1st = most expensive in US dollars. Each line is one place.</p>
	</figcaption>

	<div
		class="guided-plot"
		bind:clientWidth={plotWidth}
		bind:clientHeight={plotHeight}
		style:--exit-ms="{exitMs}ms"
		style:--dim-ms="{dimMs}ms"
		style:--draw-ms="{drawMs}ms"
	>
		<svg {width} {height} role="img" aria-labelledby="price-guided-title price-guided-desc">
			<desc id="price-guided-desc">
				Lines show each place's Big Mac price rank from {PRICE_START} to {PRICE_END}, where 1st is
				the most expensive. The story highlights groups of places; the full interactive chart and a
				table of ranks follow the story.
			</desc>

			<g class="grid" aria-hidden="true">
				{#each yearTicks as year (year)}
					<line x1={x(year)} x2={x(year)} y1={margin.top - 6} y2={height - margin.bottom + 4} />
					<text class="year-label" x={x(year)} y={margin.top - 11} text-anchor="middle">{year}</text>
				{/each}
				<text class="rank-tick" x={margin.left - 8} y={y(1)} dy="0.35em" text-anchor="end">1st</text>
			</g>

			<g
				class="base-lines"
				class:dim={view.dim}
				style:transition-delay="{plan.dimDelay}ms"
				aria-hidden="true"
			>
				{#each series as s (s.name)}
					<path d={line(s.points) ?? ''} />
				{/each}
			</g>

			<!-- One persistent overlay per featured place, so the draw runs as a CSS transition. -->
			<g class="featured-lines" aria-hidden="true">
				{#each FEATURED as featured (featured.name)}
					{@const s = byName.get(featured.name)}
					{#if s}
						{@const d = line(s.points) ?? ''}
						<g
							class="featured"
							class:shown={view.featured.includes(featured.name)}
							style:--draw-delay="{plan.drawDelay}ms"
						>
							<path class="casing" {d} pathLength="1" />
							<path class="stroke" {d} pathLength="1" stroke={colorOf(featured.name)} />
						</g>
					{/if}
				{/each}
			</g>

			<g class="labels" aria-hidden="true">
				{#each labels as label (label.name)}
					<g
						in:fade={{ duration: labelMs, delay: plan.labelDelay }}
						out:fade={{ duration: exitMs }}
					>
						<circle class="dot" cx={label.start.x} cy={label.start.y} r="3.5" fill={label.color} />
						<circle class="dot" cx={label.end.x} cy={label.end.y} r="3.5" fill={label.color} />
						<text class="start-label" x={label.start.x - 8} y={label.start.labelY} dy="0.35em" text-anchor="end"
							>{ordinal(label.start.rank)}</text
						>
						<text class="end-label" x={label.end.x + 8} y={label.end.labelY} dy="0.35em"
							><tspan class="end-name">{label.name}</tspan> <tspan class="end-rank">{ordinal(label.end.rank)}</tspan></text
						>
					</g>
				{/each}
			</g>
		</svg>

		<div class="annotation-layer" aria-hidden="true">
			{#each annotations as annotation (annotation.id)}
				<div
					class="annotation"
					class:point={annotation.point}
					class:short={annotation.short}
					class:end={annotation.end}
					style:left="{annotation.left}px"
					style:top="{annotation.top}px"
					in:fly={{ y: -6, duration: annotationMs, delay: annotation.delay }}
					out:fade={{ duration: exitMs }}
				>
					{#if annotation.title}
						<strong>{annotation.title}</strong>
					{/if}
					{#each annotation.lines as text, index (index)}
						<span>{text}</span>
					{/each}
				</div>
			{/each}
		</div>

		{#if loadError}
			<p class="guided-message" role="status">Could not load the price data.</p>
		{/if}
	</div>
</figure>

<style>
	.guided-frame {
		--paper: #fffdf8;
		--rule: #efe9dc;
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

	.guided-head,
	.guided-plot {
		background: var(--paper);
		border: 1px solid var(--rule);
	}

	.guided-head {
		padding: 14px 18px 6px;
		border-bottom: 0;
		border-radius: 10px 10px 0 0;
	}

	.guided-overline {
		margin: 0 0 4px;
		color: var(--text-muted);
		font-size: 0.65rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		line-height: 1.4;
	}

	.guided-head h3 {
		margin: 0;
		color: #392b23;
		font-size: 1.05rem;
		line-height: 1.25;
	}

	.guided-key {
		margin: 3px 0 0;
		color: var(--text-muted);
		font-size: 0.72rem;
		line-height: 1.4;
	}

	.guided-plot {
		position: relative;
		height: var(--guided-plot-height, 30rem);
		min-width: 0;
		overflow: hidden;
		border-top: 0;
		border-radius: 0 0 10px 10px;
	}

	svg {
		position: absolute;
		top: 0;
		left: 0;
		display: block;
	}

	.grid line {
		stroke: var(--chart-grid);
		stroke-width: 1;
	}

	.year-label,
	.rank-tick {
		fill: var(--text-muted);
		font-size: 10.5px;
		font-variant-numeric: tabular-nums;
	}

	path {
		fill: none;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* Dim: one opacity transition for all 38 grey lines. The delay comes from the plan. */
	.base-lines path {
		stroke: #a29d90;
		stroke-width: 1.4;
	}

	.base-lines {
		transition: opacity var(--dim-ms, 300ms) ease;
	}

	.base-lines.dim {
		opacity: 0.18;
	}

	/* Draw: pathLength="1" lets a 1-unit dash cover the whole line. Offset 1 hides it; offset 0
	   draws it left to right. Leaving lines fade out, then snap back so the next entry redraws. */
	.featured path {
		stroke-dasharray: 1 1;
		stroke-dashoffset: 1;
		opacity: 0;
		transition:
			opacity var(--exit-ms, 200ms) ease,
			stroke-dashoffset 0ms linear var(--exit-ms, 200ms);
	}

	.featured.shown path {
		stroke-dashoffset: 0;
		opacity: 1;
		transition:
			opacity 0ms linear var(--draw-delay, 0ms),
			stroke-dashoffset var(--draw-ms, 1200ms) ease-in-out var(--draw-delay, 0ms);
	}

	.casing {
		stroke: var(--paper);
		stroke-width: 6.5;
	}

	.stroke {
		stroke-width: 3.2;
	}

	.dot {
		stroke: var(--paper);
		stroke-width: 1.5;
	}

	/* Label text stays ink-coloured; the dot in the line colour is the key. */
	.start-label,
	.end-label {
		fill: var(--ink);
		font-size: 11px;
		paint-order: stroke;
		stroke: var(--paper);
		stroke-width: 3px;
		stroke-linejoin: round;
	}

	.end-name {
		font-weight: 700;
	}

	.annotation-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.annotation {
		position: absolute;
		display: grid;
		gap: 1px;
		max-width: 15rem;
		padding: 0.35rem 0.55rem;
		border: 1px solid #392b23;
		border-radius: 7px;
		background: rgb(255 253 248 / 94%);
		color: #392b23;
		font-size: 0.7rem;
		line-height: 1.3;
		white-space: nowrap;
	}

	.annotation.end {
		transform: translateX(-100%);
	}

	.annotation.point {
		padding: 0.15rem 0.4rem;
		border-radius: 6px;
		font-weight: 700;
		transform: translateY(-50%);
	}

	.annotation.point.end {
		transform: translate(-100%, -50%);
	}

	.annotation.short {
		padding: 0.12rem 0.4rem;
		font-size: 0.68rem;
		font-weight: 700;
	}

	.annotation strong {
		font-size: 0.72rem;
		font-weight: 800;
	}

	.guided-message {
		position: absolute;
		inset: auto 0 0;
		margin: 0;
		padding: 8px 18px;
		color: #8d402d;
		font-size: 0.75rem;
	}

	/* Short screens: keep the frame head to the title so the plot keeps its rows. */
	@media (max-height: 560px) {
		.guided-overline,
		.guided-key {
			display: none;
		}

		.guided-head {
			padding: 8px 14px 4px;
		}

		.guided-head h3 {
			font-size: 0.92rem;
		}
	}

	@media (max-width: 719.98px) {
		.guided-frame {
			padding: 8px;
			border-radius: 15px;
		}

		.guided-head {
			padding: 10px 12px 4px;
		}

		.guided-key {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.base-lines,
		.featured path {
			transition-duration: 0ms !important;
			transition-delay: 0ms !important;
		}
	}
</style>
