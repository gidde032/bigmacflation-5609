// Pure logic for the affordability scrollytelling story.
// Keep this module free of runtime imports: the Node tests load it without a bundler.
import type { AffordabilityRow } from './affordability';

export const STORY_START = 2004;
export const STORY_END = 2024;

export type StoryStepNumber = 1 | 2 | 3 | 4 | 5;
export type StoryStage = 'a' | 'b';
export type StoryState = { step: StoryStepNumber; stage: StoryStage };
export type RevealGroup = 'easier' | 'harder';

export type Camera = { center: [number, number]; k: number };

export type Callout = {
	id: string;
	text: string;
	coordinates: [number, number];
	/** Label offset from the anchor point, in screen pixels. */
	dx: number;
	dy: number;
	anchor: 'start' | 'end';
};

export type StageView = {
	reveal: RevealGroup[];
	/** null is the world view (d3.zoomIdentity). */
	camera: Camera | null;
	callouts: string[];
	controls: boolean;
};

export type CopyPart = string | { note: number };
export type NotePart = string | { em: string } | { url: string };

export type StoryStepConfig = {
	step: StoryStepNumber;
	key: string;
	heading: string;
	body: CopyPart[];
	announce: string;
};

// Timing (ms). Reduced motion sets every value to 0 in the components.
export const FILL_MS = 400;
export const STAGGER_MS = 800;
export const CAMERA_MS = 750;
export const CALLOUT_IN_MS = 300;
export const CALLOUT_OUT_MS = 200;
export const CALLOUT_STAGGER_MS = 150;
export const EXPLORE_FILL_MS = 150;

// Progress thresholds (0–100). Five equal steps; stage b starts halfway through steps 2–5.
export const STEP_STARTS: Record<StoryStepNumber, number> = { 1: 0, 2: 20, 3: 40, 4: 60, 5: 80 };
export const STAGE_B_STARTS: Partial<Record<StoryStepNumber, number>> = { 2: 30, 3: 50, 4: 70, 5: 90 };

export const CAMERAS = {
	eastAsia: { center: [105, 33], k: 2.5 },
	northeastAsia: { center: [127, 32], k: 3.5 },
	southeastAsiaOceania: { center: [125, -10], k: 2 }
} satisfies Record<string, Camera>;

export const CALLOUTS: Record<string, Callout> = {
	china: { id: 'china', text: 'China ×3.5', coordinates: [104, 35], dx: 34, dy: -34, anchor: 'start' },
	taiwan: { id: 'taiwan', text: 'Taiwan +108%', coordinates: [120.9, 23.7], dx: -30, dy: 22, anchor: 'end' },
	'south-korea': { id: 'south-korea', text: 'South Korea +50%', coordinates: [127.8, 36.4], dx: -22, dy: -30, anchor: 'end' },
	japan: { id: 'japan', text: 'Japan −33%', coordinates: [138.3, 36.4], dx: 26, dy: 28, anchor: 'start' },
	indonesia: { id: 'indonesia', text: 'Indonesia +204%', coordinates: [113.5, -1.5], dx: -26, dy: 40, anchor: 'end' }
};

// One row per stage. Between neighbouring rows exactly one of reveal, camera, or controls changes;
// callouts enter only after that change finishes. planTransition keeps skips sequential too.
export const STAGES: Record<`${StoryStepNumber}${StoryStage}`, StageView> = {
	'1a': { reveal: [], camera: null, callouts: [], controls: false },
	'1b': { reveal: [], camera: null, callouts: [], controls: false },
	'2a': { reveal: ['easier'], camera: null, callouts: [], controls: false },
	'2b': { reveal: ['easier'], camera: CAMERAS.eastAsia, callouts: ['china'], controls: false },
	'3a': { reveal: ['easier', 'harder'], camera: CAMERAS.eastAsia, callouts: [], controls: false },
	'3b': {
		reveal: ['easier', 'harder'],
		camera: CAMERAS.northeastAsia,
		callouts: ['taiwan', 'south-korea', 'japan'],
		controls: false
	},
	'4a': { reveal: ['easier', 'harder'], camera: CAMERAS.southeastAsiaOceania, callouts: [], controls: false },
	'4b': {
		reveal: ['easier', 'harder'],
		camera: CAMERAS.southeastAsiaOceania,
		callouts: ['indonesia'],
		controls: false
	},
	'5a': { reveal: ['easier', 'harder'], camera: null, callouts: [], controls: false },
	'5b': { reveal: ['easier', 'harder'], camera: null, callouts: [], controls: true }
};

/** Stage order used by the story, from first to last. Step 1 has a single stage. */
export const STAGE_SEQUENCE: StoryState[] = [
	{ step: 1, stage: 'a' },
	{ step: 2, stage: 'a' },
	{ step: 2, stage: 'b' },
	{ step: 3, stage: 'a' },
	{ step: 3, stage: 'b' },
	{ step: 4, stage: 'a' },
	{ step: 4, stage: 'b' },
	{ step: 5, stage: 'a' },
	{ step: 5, stage: 'b' }
];

export const STORY_STEPS: StoryStepConfig[] = [
	{
		step: 1,
		key: 'price-is-not-the-story',
		heading: 'Price does not tell the whole story.',
		body: [
			'Dollar prices do not always accurately represent what a Big Mac truly costs a local buyer. This map compares the local menu price with average local income: how many Big Macs one day of GDP per capita buys. Countries are shaded based on the change from 2004 to 2024.'
		],
		announce: 'Step 1 of 5. World map, all places neutral.'
	},
	{
		step: 2,
		key: 'most-places-easier',
		heading: 'Most places got easier, and China improved the most.',
		body: [
			"In 25 of 37 places, one day of average income bought more Big Macs in 2024 than in 2004. In China, it bought 2.8 Big Macs in 2004 and 10.0 in 2024, 3.5 times as many. The average income in yuan grew 8.5 times compared to the menu price's 2.4x growth, and in 2021, China's government declared an end to extreme poverty in rural areas.",
			{ note: 1 }
		],
		announce: 'Step 2 of 5. Places that got easier are shown in green, then the map zooms to China.'
	},
	{
		step: 3,
		key: 'opposite-results',
		heading: 'Similar drops in rank produced opposite results.',
		body: [
			'Japan, South Korea, and Taiwan all fell in the USD price rankings. In Taiwan, the price stayed at NT$75 for 20 years while income doubled, so affordability rose 108%. Similarly, South Korea rose 50%. However, Japan fell 33%, the largest drop in Asia-Pacific. Its menu price rose 77%, but average income in yen rose only 19%.',
			{ note: 2 },
			" A weak yen made imported ingredients more expensive, and McDonald's Japan raised prices three times in 10 months.",
			{ note: 3 }
		],
		announce: 'Step 3 of 5. Places that got harder are shown in pink, then the map zooms to Japan, South Korea, and Taiwan.'
	},
	{
		step: 4,
		key: 'southeast-asia',
		heading: 'Southeast Asia gained the most after China.',
		body: [
			'In Indonesia, one day of income bought 1.7 Big Macs in 2004 and 5.3 in 2024, an increase of 204%. Real income per person more than doubled over 25 years.',
			{ note: 4 },
			' The Philippines (+59%), Singapore (+39%), Malaysia (+17%), and Thailand (+13%) also gained. In Oceania, New Zealand rose 18%. Australia stayed about level (−2%).'
		],
		announce: 'Step 4 of 5. The map zooms to Southeast Asia and Oceania.'
	},
	{
		step: 5,
		key: 'income-growth',
		heading: 'Income growth mostly determines affordability.',
		body: [
			'A fall in the USD rankings can come with easier or harder Big Macs, because the main difference-maker is how local income grows compared to the menu price. That said, affordability still does not show the full picture or explain menu price changes. The next section compares Big Mac prices with inflation to do that. First, explore the map: change the years, zoom/pan, and hover a country to see details.'
		],
		announce: 'Step 5 of 5. World view.'
	}
];

export const UNLOCK_ANNOUNCEMENT = 'Map controls are unlocked. Change the years, zoom, and pan.';

export const NOTES: { id: number; parts: NotePart[] }[] = [
	{
		id: 1,
		parts: [
			`"China's Xi Declares 'Complete Victory' against Rural Poverty," `,
			{ em: 'Al Jazeera' },
			', February 25, 2021, ',
			{ url: 'https://www.aljazeera.com/news/2021/2/25/chinas-xi-declares-complete-victory-against-rural-poverty' },
			'.'
		]
	},
	{
		id: 2,
		parts: [
			'Rui Xu and Kaustubh Chahande, "Structural Barriers to Wage Income Growth in Japan," IMF Selected Issues Paper SIP/2023/031 (Washington, DC: International Monetary Fund, 2023), ',
			{ url: 'https://doi.org/10.5089/9798400241734.018' },
			'.'
		]
	},
	{
		id: 3,
		parts: [
			`Rocky Swift, "McDonald's Japan Hikes Prices for 3rd Time in 10 Months on Surging Costs," `,
			{ em: 'Reuters' },
			', January 6, 2023, via Investing.com, ',
			{ url: 'https://m.investing.com/news/stock-market-news/mcdonalds-japan-hikes-prices-for-3rd-time-in-10-months-on-surging-costs-2974368' },
			'.'
		]
	},
	{
		id: 4,
		parts: [
			'OECD, "Executive Summary," in ',
			{ em: 'OECD Economic Surveys: Indonesia 2024' },
			' (Paris: OECD Publishing, 2024), ',
			{ url: 'https://www.oecd.org/en/publications/2024/11/oecd-economic-surveys-indonesia-2024_e3ab8960/full-report/executive-summary_5a63192f.html' },
			'.'
		]
	}
];

const SUPERSCRIPTS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

export function superscript(note: number): string {
	return String(note)
		.split('')
		.map((digit) => SUPERSCRIPTS[Number(digit)])
		.join('');
}

/** Plain text of a step body, with note markers as superscript digits. */
export function bodyText(body: CopyPart[]): string {
	return body.map((part) => (typeof part === 'string' ? part : superscript(part.note))).join('');
}

function clampProgress(progress: number): number {
	if (!Number.isFinite(progress)) return 0;
	return Math.min(100, Math.max(0, progress));
}

/** Map scroll progress (0–100, clamped) to the active step and sub-stage. */
export function stepFromProgress(progress: number): StoryState {
	const value = clampProgress(progress);
	let step: StoryStepNumber = 1;
	for (const candidate of [2, 3, 4, 5] as const) {
		if (value >= STEP_STARTS[candidate]) step = candidate;
	}
	const stageB = STAGE_B_STARTS[step];
	return { step, stage: stageB !== undefined && value >= stageB ? 'b' : 'a' };
}

export function stageView(state: StoryState): StageView {
	return STAGES[`${state.step}${state.stage}`];
}

export function stageIndex(state: StoryState): number {
	return STAGE_SEQUENCE.findIndex((item) => item.step === state.step && item.stage === state.stage);
}

function sameCamera(a: Camera | null, b: Camera | null): boolean {
	if (a === null || b === null) return a === b;
	return a.k === b.k && a.center[0] === b.center[0] && a.center[1] === b.center[1];
}

/** Which channels change between two stage views. */
export function changedChannels(previous: StageView, next: StageView) {
	return {
		reveal: previous.reveal.join() !== next.reveal.join(),
		camera: !sameCamera(previous.camera, next.camera),
		controls: previous.controls !== next.controls,
		calloutsEnter: next.callouts.some((id) => !previous.callouts.includes(id)),
		calloutsExit: previous.callouts.some((id) => !next.callouts.includes(id))
	};
}

export type TransitionPlan = {
	/** When changed fills start (after leaving callouts or controls). */
	fillDelay: number;
	/** When the camera starts (after the fills). */
	cameraDelay: number;
	/** When entering controls start (after the camera). */
	controlsDelay: number;
	/** When entering callouts start (last). */
	calloutDelay: number;
};

export type HiddenChanges = {
	/** The camera moves although the views agree (the reader zoomed in explore mode). */
	cameraMoves?: boolean;
	/** Fills change although the views agree (the reader picked other years in explore mode). */
	fillChanges?: boolean;
};

export const CONTROLS_MS = 200;
const NO_DELAY: TransitionPlan = { fillDelay: 0, cameraDelay: 0, controlsDelay: 0, calloutDelay: 0 };

/**
 * Sequence a stage change so only one thing moves at a time, even when the reader skips stages:
 * leaving callouts and controls, then fills, then the camera, then entering controls and callouts.
 */
export function planTransition(
	previous: StageView | null,
	next: StageView,
	reducedMotion = false,
	hidden: HiddenChanges = {}
): TransitionPlan {
	if (reducedMotion || previous === null) return NO_DELAY;
	const changes = changedChannels(previous, next);
	const controlsLeave = previous.controls && !next.controls;
	let time = changes.calloutsExit || controlsLeave ? Math.max(CALLOUT_OUT_MS, CONTROLS_MS) : 0;

	const fillDelay = time;
	if (changes.reveal || hidden.fillChanges) {
		const adds = next.reveal.some((group) => !previous.reveal.includes(group)) || hidden.fillChanges;
		if (next.controls) time += EXPLORE_FILL_MS;
		else time += adds ? FILL_MS + STAGGER_MS : FILL_MS;
	}

	const cameraDelay = time;
	if (changes.camera || hidden.cameraMoves) time += CAMERA_MS;

	return { fillDelay, cameraDelay, controlsDelay: time, calloutDelay: time };
}

export type ChangeEntity = { name: string; change: number | undefined };

export function groupOf(change: number | undefined): RevealGroup | undefined {
	if (change === undefined || !Number.isFinite(change) || change === 1) return undefined;
	return change > 1 ? 'easier' : 'harder';
}

/**
 * Filtering: in the story, a place shows its colour and change only after its group is revealed.
 * A null view is explore mode, where every place is revealed.
 */
export function isRevealedIn(view: StageView | null, change: number | undefined): boolean {
	if (!view) return true;
	const group = groupOf(change);
	return group !== undefined && view.reveal.includes(group);
}

export type PlaceSummary = { name: string; price: string; gdp: string; bigMacs: string; change?: string };

/** Accessible label for a map place. It leaves out the change while the place is unrevealed. */
export function placeLabel({ name, price, gdp, bigMacs, change }: PlaceSummary): string {
	const changePart = change === undefined ? '' : ` Change: ${change}.`;
	return `${name}. Big Mac local price: ${price}. GDP per capita per day: ${gdp}. Big Macs per day: ${bigMacs}.${changePart}`;
}

/**
 * Rank the entities of one group for the fade-in stagger.
 * Ascending |log2(change)| so the largest changes arrive last; ties break by name.
 * Returns name → rank (0-based).
 */
export function revealOrder(entities: ChangeEntity[], group: RevealGroup): Map<string, number> {
	const members = entities
		.filter((entity) => groupOf(entity.change) === group)
		.map((entity) => ({ name: entity.name, size: Math.abs(Math.log2(entity.change as number)) }))
		.sort((a, b) => a.size - b.size || a.name.localeCompare(b.name));
	return new Map(members.map((member, rank) => [member.name, rank]));
}

/** Delay for a rank: rank / (n − 1) × STAGGER_MS. */
export function revealDelay(rank: number, count: number, stagger = STAGGER_MS): number {
	if (count <= 1) return 0;
	return (rank / (count - 1)) * stagger;
}

type RankingRow = Pick<AffordabilityRow, 'name' | 'region' | 'date' | 'GDP_local' | 'local_price'>;

export type AffordabilityRank = {
	rank: number;
	name: string;
	region: string;
	start: number;
	end: number;
	change: number;
};

function perDay(row: RankingRow): number {
	return row.GDP_local / 365 / row.local_price;
}

/**
 * Rank places by affordability change from start to end (largest gain first).
 * Not wired into the page yet; available for the Viz 2 → 3 transition.
 */
export function affordabilityRanking(rows: RankingRow[], start: number, end: number): AffordabilityRank[] {
	const byName = new Map<string, { region: string; start?: RankingRow; end?: RankingRow }>();
	for (const row of rows) {
		if (!(row.local_price > 0) || !(row.GDP_local > 0)) continue;
		const entry = byName.get(row.name) ?? { region: row.region };
		if (row.date === start) entry.start = row;
		if (row.date === end) entry.end = row;
		byName.set(row.name, entry);
	}
	return [...byName.entries()]
		.filter(([, entry]) => entry.start && entry.end)
		.map(([name, entry]) => {
			const startValue = perDay(entry.start as RankingRow);
			const endValue = perDay(entry.end as RankingRow);
			return { name, region: entry.region, start: startValue, end: endValue, change: endValue / startValue };
		})
		.sort((a, b) => b.change - a.change || a.name.localeCompare(b.name))
		.map((item, index) => ({ rank: index + 1, ...item }));
}
