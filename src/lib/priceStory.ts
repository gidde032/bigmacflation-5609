// Pure logic for the price-rankings scrollytelling story (Viz 1).
// Keep this module free of runtime imports: the Node tests load it without a bundler.

/** Shared comparison window for all three charts. */
export const PRICE_START = 2004;
export const PRICE_END = 2024;
/** Most places ranked in any year of the window (38 through 2022, 37 after). */
export const RANK_ROWS = 38;

export type PriceStepNumber = 1 | 2 | 3 | 4;

export type FeaturedCountry = { name: string; slot: number };

/** Story countries and their fixed highlight colour slots (BumpChart palette indices). */
export const FEATURED: FeaturedCountry[] = [
	{ name: 'Uruguay', slot: 0 },
	{ name: 'Poland', slot: 1 },
	{ name: 'South Korea', slot: 2 },
	{ name: 'Taiwan', slot: 6 },
	{ name: 'Japan', slot: 7 }
];

/** Highlight palette shared by the guided chart and BumpChart. */
export const HIGHLIGHT_COLORS = [
	'#2a78d6',
	'#eb6834',
	'#1baf7a',
	'#eda100',
	'#e87ba4',
	'#008300',
	'#6250d6',
	'#e34948'
];

export type AnnotationId = 'rising' | 'falling' | 'japan-start' | 'japan-end';

export type Annotation = {
	id: AnnotationId;
	title?: string;
	lines: string[];
	/**
	 * One-line version for small plots, where the full box or a point callout would cover
	 * featured lines. It sits in a top corner of the plot, clear of the featured lines in the
	 * years it spans (checked at 390 × 844 and 844 × 390); row stacks two boxes.
	 */
	compact?: { text: string; corner: 'top-left' | 'top-right'; row: number };
	/** A point on a country's line, or a top corner of the plot area. */
	anchor: { name: string; year: number } | { corner: 'top-left' | 'top-right' };
	/** Offset from the anchor in screen pixels. */
	dx: number;
	dy: number;
	align: 'start' | 'end';
};

export const ANNOTATIONS: Record<AnnotationId, Annotation> = {
	rising: {
		id: 'rising',
		title: 'Rising in rank',
		lines: ['Uruguay +36 places', 'Poland +15 places'],
		compact: { text: 'Rising: Uruguay +36, Poland +15', corner: 'top-left', row: 0 },
		anchor: { corner: 'top-left' },
		dx: 8,
		dy: 6,
		align: 'start'
	},
	falling: {
		id: 'falling',
		title: 'Falling in rank',
		lines: ['South Korea −17', 'Taiwan −18', 'Japan −12', 'All three cost more in US$ in 2024'],
		compact: { text: 'Falling in rank, but pricier in US$', corner: 'top-right', row: 0 },
		anchor: { corner: 'top-right' },
		dx: -8,
		dy: 6,
		align: 'end'
	},
	'japan-start': {
		id: 'japan-start',
		lines: ['2004: $2.32 · ¥262'],
		compact: { text: '2004: $2.32 · ¥262', corner: 'top-left', row: 0 },
		anchor: { name: 'Japan', year: 2004 },
		dx: 6,
		dy: -18,
		align: 'start'
	},
	'japan-end': {
		id: 'japan-end',
		lines: ['2024: $3.12 · ¥465'],
		compact: { text: '2024: $3.12 · ¥465', corner: 'top-right', row: 1 },
		anchor: { name: 'Japan', year: 2024 },
		dx: -6,
		dy: -18,
		align: 'end'
	}
};

export type StepView = {
	/** Fade the lines of every place that is not featured. */
	dim: boolean;
	/** Places drawn in colour, with endpoint labels. */
	featured: string[];
	annotations: AnnotationId[];
};

// One group at a time: the risers fade back before the fallers draw.
export const STEP_VIEWS: Record<PriceStepNumber, StepView> = {
	1: { dim: false, featured: [], annotations: [] },
	2: { dim: true, featured: ['Uruguay', 'Poland'], annotations: ['rising'] },
	3: { dim: true, featured: ['South Korea', 'Taiwan', 'Japan'], annotations: ['falling'] },
	4: { dim: true, featured: ['Japan'], annotations: ['japan-start', 'japan-end'] }
};

// Progress thresholds (0–100). Four equal steps.
export const STEP_STARTS: Record<PriceStepNumber, number> = { 1: 0, 2: 25, 3: 50, 4: 75 };

/** Map scroll progress (0–100, clamped) to the active step. */
export function stepFromProgress(progress: number): PriceStepNumber {
	const value = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;
	let step: PriceStepNumber = 1;
	for (const candidate of [2, 3, 4] as const) {
		if (value >= STEP_STARTS[candidate]) step = candidate;
	}
	return step;
}

// Timing (ms). Reduced motion sets every value to 0 in the components.
export const EXIT_MS = 200;
export const DIM_MS = 300;
export const DRAW_MS = 1200;
export const LABEL_MS = 250;
export const ANNOTATION_MS = 300;
export const ANNOTATION_STAGGER_MS = 150;

/** Which channels change between two step views. Labels follow the featured lines. */
export function changedChannels(previous: StepView, next: StepView) {
	return {
		dim: previous.dim !== next.dim,
		linesExit: previous.featured.some((name) => !next.featured.includes(name)),
		linesEnter: next.featured.some((name) => !previous.featured.includes(name)),
		annotationsExit: previous.annotations.some((id) => !next.annotations.includes(id)),
		annotationsEnter: next.annotations.some((id) => !previous.annotations.includes(id))
	};
}

export type TransitionPlan = {
	/** When the unrelated lines start to fade in or out (after leaving elements). */
	dimDelay: number;
	/** When entering featured lines start to draw (after the dim change). */
	drawDelay: number;
	/** When entering endpoint labels appear (after the draw). */
	labelDelay: number;
	/** When entering annotations appear (last). */
	annotationDelay: number;
};

const NO_DELAY: TransitionPlan = { dimDelay: 0, drawDelay: 0, labelDelay: 0, annotationDelay: 0 };

/**
 * Sequence a step change so one thing moves at a time, even when the reader skips steps:
 * leaving lines, labels, and annotations, then the dim change, then the draw, then labels,
 * then annotations.
 */
export function planTransition(
	previous: StepView | null,
	next: StepView,
	reducedMotion = false
): TransitionPlan {
	if (reducedMotion || previous === null) return NO_DELAY;
	const changes = changedChannels(previous, next);
	let time = changes.linesExit || changes.annotationsExit ? EXIT_MS : 0;

	const dimDelay = time;
	if (changes.dim) time += DIM_MS;

	const drawDelay = time;
	if (changes.linesEnter) time += DRAW_MS;

	const labelDelay = time;
	if (changes.linesEnter) time += LABEL_MS;

	return { dimDelay, drawDelay, labelDelay, annotationDelay: time };
}

export type PriceStepConfig = {
	step: PriceStepNumber;
	key: string;
	heading: string;
	body: string;
	announce: string;
};

export const PRICE_STEPS: PriceStepConfig[] = [
	{
		step: 1,
		key: 'how-to-read',
		heading: "Every line is one place's Big Mac price rank.",
		body: "Each year, up to 38 places are ranked by the US-dollar price of a Big Mac, from 1st (most expensive) to last. Follow a line to see how one place's price compares with everyone else's from 2004 to 2024.",
		announce: "Step 1 of 4. All 38 places' price ranks from 2004 to 2024."
	},
	{
		step: 2,
		key: 'risers',
		heading: 'Uruguay and Poland climbed the rankings.',
		body: 'Uruguay went from the cheapest Big Mac in the index in 2004 (38th, $1.00) to the second most expensive in 2024 ($7.06), a climb of 36 places, the largest of any place. Poland rose 15 places, from 28th to 13th, as its US-dollar price more than tripled ($1.63 to $5.12).',
		announce: 'Step 2 of 4. Uruguay and Poland are highlighted rising in rank; other lines fade.'
	},
	{
		step: 3,
		key: 'fallers',
		heading: 'South Korea, Taiwan, and Japan fell, but their prices rose.',
		body: 'South Korea fell 17 places (7th to 24th), Taiwan 18 (19th to 37th), and Japan 12 (17th to 29th), among the largest drops in the index. Yet a Big Mac cost more in US dollars in 2024 than in 2004 in all three: 49% more in South Korea, 34% more in Japan, and 4% more in Taiwan. They fell because prices elsewhere rose faster.',
		announce: 'Step 3 of 4. South Korea, Taiwan, and Japan are highlighted falling in rank.'
	},
	{
		step: 4,
		key: 'japan',
		heading: 'A lower rank is not a cheaper Big Mac.',
		body: 'In Japan, a Big Mac cost ¥262 in 2004 and ¥465 in 2024, 77% more, or $3.12 instead of $2.32. Japan still dropped from 17th to 29th, because a rank only compares places with each other. To see what a Big Mac costs a local buyer, the next section compares the menu price with local income.',
		announce: 'Step 4 of 4. Japan is highlighted with its 2004 and 2024 prices.'
	}
];

export const EXPLORE_INTRO =
	'Explore all 38 places. The five story countries start selected: click a line or name to change the selection, hover for details, or filter by region.';

export const PRICE_TAKEAWAY =
	'In 2024, Switzerland had the most expensive Big Mac at $8.12. Uruguay climbed 36 places from last to second, while South Korea, Taiwan, and Japan fell 12–18 places even though their US-dollar prices rose.';

/** English ordinal: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, ... */
export function ordinal(n: number): string {
	const lastTwo = n % 100;
	if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
	const suffix = ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
	return `${n}${suffix}`;
}

/**
 * Spread label positions so neighbours are at least minGap apart. Keeps their order and
 * returns the adjusted positions in the input order. Overlapping labels are pushed down.
 */
export function dodge(ys: number[], minGap: number): number[] {
	const order = ys.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y || a.index - b.index);
	const result = [...ys];
	let previous = -Infinity;
	for (const item of order) {
		const y = Math.max(item.y, previous + minGap);
		result[item.index] = y;
		previous = y;
	}
	return result;
}
