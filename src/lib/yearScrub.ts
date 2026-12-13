// Pure logic for the bump chart's camera year scrubber (Viz 1).
// Keep this module free of runtime imports: the Node tests load it without a bundler.
import type { GestureMode } from './handGestures';

/** The middle of the camera frame covers the whole year range, so nobody has to reach its edges. */
export const SCRUB_ZONE = { left: 0.15, right: 0.85 };
/** Extra travel (in years) past the halfway point before the year changes, to stop flicker. */
const HYSTERESIS = 0.15;
/** A longer gap between tracking frames drops an unfinished drag. */
const STALE_MS = 250;

export type YearWindow = [number, number];

export type ScrubState = {
	/** Year under the hand; null when no hand is tracked. */
	cursor: number | null;
	/** Hand that owns the cursor, so another hand cannot borrow its drag anchor. */
	handId: number | null;
	/** Start year of a drag in progress. */
	dragStart: number | null;
	/** Pinned year window, earlier year first. */
	window: YearWindow | null;
	time: number | null;
};

export type ScrubInput = {
	mode: GestureMode;
	/** Mirrored horizontal hand position as a share of the camera preview (0 is left). */
	fraction: number | null;
	handId?: number | null;
	time: number;
};

export function initialScrub(): ScrubState {
	return { cursor: null, handId: null, dragStart: null, window: null, time: null };
}

export function yearAtPosition(
	fraction: number,
	start: number,
	end: number,
	previous: number | null = null
): number {
	const share = (fraction - SCRUB_ZONE.left) / (SCRUB_ZONE.right - SCRUB_ZONE.left);
	const exact = start + Math.min(1, Math.max(0, share)) * (end - start);
	if (previous !== null && Math.abs(exact - previous) <= 0.5 + HYSTERESIS) return previous;
	return Math.round(exact);
}

/** Two different years make a window in either order; the same year twice clears it. */
export function yearWindow(a: number, b: number): YearWindow | null {
	return a === b ? null : [Math.min(a, b), Math.max(a, b)];
}

export function scrub(state: ScrubState, input: ScrubInput, start: number, end: number): ScrubState {
	const stale = state.time !== null && input.time - state.time > STALE_MS;
	const handId = input.handId ?? null;
	const sameHand = handId === state.handId;
	const previousCursor = sameHand && !stale ? state.cursor : null;
	const dragStart = stale || !sameHand ? null : state.dragStart;
	const next = { ...state, handId, dragStart, time: input.time };
	const year = input.fraction === null ? null : yearAtPosition(input.fraction, start, end, previousCursor);

	if (input.mode === 'idle' || year === null) return { ...next, cursor: null, handId: null, dragStart: null };
	// Two hands do not move the cursor; they only drop an unfinished drag.
	if (input.mode === 'zooming') return { ...next, dragStart: null };
	if (input.mode === 'release') return { ...next, cursor: year, dragStart: null };
	if (input.mode === 'pinching' || input.mode === 'panning') {
		// The drag starts at the year the reader saw before pinching.
		return { ...next, cursor: year, dragStart: dragStart ?? previousCursor ?? year };
	}
	// Pointing. After a drag, the end is the last year seen while pinched, not the release frame.
	if (dragStart !== null && state.cursor !== null) {
		return { ...next, cursor: year, dragStart: null, window: yearWindow(dragStart, state.cursor) };
	}
	return { ...next, cursor: year, dragStart: null };
}

export type Mover = {
	name: string;
	from: number;
	to: number;
	/** Places climbed (toward rank 1); negative is a fall. */
	change: number;
	/** Places with the same change that did not make the list. */
	tied: number;
};

type RankSeries = { name: string; points: { year: number; rank: number }[] };

/** The biggest rank climbers and fallers between two years, among places with data in both. */
export function movers(series: RankSeries[], start: number, end: number, count = 2) {
	const changes = series.flatMap((s) => {
		const from = s.points.find((p) => p.year === start)?.rank;
		const to = s.points.find((p) => p.year === end)?.rank;
		return from === undefined || to === undefined
			? []
			: [{ name: s.name, from, to, change: from - to, tied: 0 }];
	});
	const top = (direction: 1 | -1): Mover[] => {
		const sorted = changes
			.filter((item) => item.change * direction > 0)
			.sort((a, b) => (b.change - a.change) * direction || a.to - b.to || a.name.localeCompare(b.name));
		const shown = sorted.slice(0, count);
		const last = shown.at(-1);
		if (last) last.tied = sorted.slice(count).filter((item) => item.change === last.change).length;
		return shown;
	};
	return { climbers: top(1), fallers: top(-1) };
}
