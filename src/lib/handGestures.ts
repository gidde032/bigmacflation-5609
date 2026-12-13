/** Pure camera geometry and gesture interpretation; no browser or model dependency. */
export type Point = { x: number; y: number };
export type Landmark = Point & { z?: number };
export type GestureHand = { id: number; point: Point; pinchRatio: number; visible: boolean };
export type GestureAction =
	| { kind: 'pan'; from: Point; to: Point }
	| { kind: 'zoom'; from: [Point, Point]; to: [Point, Point] };
export type GestureMode = 'idle' | 'pointing' | 'pinching' | 'panning' | 'zooming' | 'release';
export type GestureResult = { mode: GestureMode; cursor: Point | null; handId?: number; action?: GestureAction };

export const HAND_CONNECTIONS = [
	[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
	[5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15],
	[15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
] as const;

export function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); }
export function midpoint(a: Point, b: Point): Point { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

/** CSS object-fit: cover, centered, horizontally mirrored. Outside points stay outside. */
export function cameraPoint(point: Point, video: Point, viewport: Point): Point {
	const scale = Math.max(viewport.x / video.x, viewport.y / video.y);
	return {
		x: (1 - point.x) * video.x * scale + (viewport.x - video.x * scale) / 2,
		y: point.y * video.y * scale + (viewport.y - video.y * scale) / 2
	};
}

/** Normalize pinch distance to palm length using source pixels, independent of camera distance. */
export function pinchRatio(landmarks: Landmark[], video: Point): number {
	if (landmarks.length !== 21) return Infinity;
	const pixel = (index: number) => ({ x: landmarks[index].x * video.x, y: landmarks[index].y * video.y });
	const palm = distance(pixel(0), pixel(9));
	return palm > 1 ? distance(pixel(4), pixel(8)) / palm : Infinity;
}

/** Associate hands by nearest wrist; model result ordering and handedness can change. */
export class HandIdentity {
	private previous: { id: number; wrist: Point }[] = [];
	private nextId = 0;
	reset() { this.previous = []; }
	identify(landmarks: Landmark[][]) {
		const available = new Map(this.previous.map((hand) => [hand.id, hand]));
		const assigned = new Map<number, number>();
		const candidates = landmarks.flatMap((hand, index) => this.previous.map((old) => ({
			index, id: old.id, distance: distance(hand[0], old.wrist)
		}))).sort((a, b) => a.distance - b.distance);
		for (const candidate of candidates) {
			if (candidate.distance > 0.25 || assigned.has(candidate.index) || !available.has(candidate.id)) continue;
			assigned.set(candidate.index, candidate.id);
			available.delete(candidate.id);
		}
		const hands = landmarks.map((hand, index) => ({ id: assigned.get(index) ?? this.nextId++, landmarks: hand }));
		this.previous = hands.map((hand) => ({ id: hand.id, wrist: hand.landmarks[0] }));
		return hands;
	}
}

// Preserve the existing pinch-drag onset and smoothing. Selection is a separate
// country dwell, so finger motion during a pinch never competes with selecting.
const PINCH_IN = 0.35;
const PINCH_OUT = 0.55;
const DRAG_PX = 10;
const REARM_MS = 80;
const STALE_MS = 250;

export class HandGestures {
	private pinched = new Map<number, boolean>();
	private points = new Map<number, Point>();
	private armed = false;
	private openSince: number | null = null;
	private lastTime: number | null = null;
	private single: { id: number; origin: Point; last: Point; dragged: boolean } | null = null;
	private pair: { ids: [number, number]; last: [Point, Point] } | null = null;
	private primary: number | null = null;

	reset() {
		this.pinched.clear(); this.points.clear(); this.armed = false; this.openSince = null;
		this.lastTime = null; this.single = null; this.pair = null; this.primary = null;
	}

	update(hands: GestureHand[], time: number): GestureResult {
		const valid = hands.filter((hand) => hand.visible && Number.isFinite(hand.point.x)
			&& Number.isFinite(hand.point.y) && Number.isFinite(hand.pinchRatio));
		if (!Number.isFinite(time) || !valid.length) { this.reset(); return { mode: 'idle', cursor: null }; }
		if (this.lastTime !== null && (time - this.lastTime > STALE_MS || time <= this.lastTime)) this.reset();
		this.lastTime = time;
		const previousPoints = new Map(this.points);
		const ids = new Set(valid.map((hand) => hand.id));
		for (const id of this.points.keys()) if (!ids.has(id)) { this.points.delete(id); this.pinched.delete(id); }
		const smoothed = valid.map((hand) => {
			const old = this.points.get(hand.id);
			const point = old ? { x: old.x + 0.5 * (hand.point.x - old.x), y: old.y + 0.5 * (hand.point.y - old.y) } : hand.point;
			this.points.set(hand.id, point);
			const closed = hand.pinchRatio < (this.pinched.get(hand.id) ? PINCH_OUT : PINCH_IN);
			this.pinched.set(hand.id, closed);
			return { ...hand, point, closed };
		});
		if (this.primary === null || !ids.has(this.primary)) this.primary = smoothed[0].id;
		const primary = smoothed.find((hand) => hand.id === this.primary)!;
		const closed = smoothed.filter((hand) => hand.closed).sort((a, b) => a.id - b.id);
		const allOpen = closed.length === 0;
		if (!this.armed) {
			if (allOpen) {
				this.openSince ??= time;
				if (time - this.openSince >= REARM_MS) this.armed = true;
			} else this.openSince = null;
			return { mode: allOpen ? 'pointing' : 'release', cursor: primary.point, handId: primary.id };
		}

		if (this.pair) {
			const pair = this.pair.ids.map((id) => closed.find((hand) => hand.id === id));
			if (!pair[0] || !pair[1]) return this.cancel(primary.point, primary.id);
			const to: [Point, Point] = [pair[0].point, pair[1].point];
			const from = this.pair.last;
			this.pair.last = to;
			return { mode: 'zooming', cursor: midpoint(...to), action: { kind: 'zoom', from, to } };
		}
		if (closed.length >= 2) {
			const pair = closed.slice(0, 2);
			this.single = null;
			this.pair = { ids: [pair[0].id, pair[1].id], last: [pair[0].point, pair[1].point] };
			return { mode: 'zooming', cursor: midpoint(pair[0].point, pair[1].point) };
		}
		if (this.single) {
			const hand = smoothed.find((item) => item.id === this.single!.id);
			if (!hand) return this.cancel(primary.point, primary.id);
			if (!hand.closed) {
				this.cancel(hand.point, hand.id);
				return { mode: 'pointing', cursor: hand.point, handId: hand.id };
			}
			this.single.dragged ||= distance(hand.point, this.single.origin) > DRAG_PX;
			const from = this.single.last;
			this.single.last = hand.point;
			return { mode: this.single.dragged ? 'panning' : 'pinching', cursor: hand.point, handId: hand.id,
				...(this.single.dragged ? { action: { kind: 'pan' as const, from, to: hand.point } } : {}) };
		}
		if (closed.length) {
			const hand = closed[0];
			this.primary = hand.id;
			// Keep the original pre-pinch anchor for the existing drag threshold.
			const origin = previousPoints.get(hand.id) ?? hand.point;
			this.single = { id: hand.id, origin, last: hand.point, dragged: false };
			return { mode: 'pinching', cursor: hand.point, handId: hand.id };
		}
		return { mode: 'pointing', cursor: primary.point, handId: primary.id };
	}

	private cancel(cursor: Point, handId: number): GestureResult {
		this.single = null; this.pair = null; this.armed = false; this.openSince = null;
		return { mode: 'release', cursor, handId };
	}
}

export const COUNTRY_DWELL_MS = 1200;
export type DwellResult = { progress: number; country?: string };

/** Tolerate all movement within one country; select once until the target changes. */
export class CountryDwell {
	private pending: { country: string; started: number } | null = null;
	private lockedCountry: string | null = null;
	private lastTime: number | null = null;

	/** Navigation/normal controls cancel progress without reselecting a held target. */
	cancel() { this.pending = null; this.lastTime = null; }
	reset() { this.cancel(); this.lockedCountry = null; }

	update(country: string | null, time: number): DwellResult {
		if (!Number.isFinite(time)) { this.cancel(); return { progress: 0 }; }
		if (this.lastTime !== null && (time <= this.lastTime || time - this.lastTime > STALE_MS)) this.cancel();
		this.lastTime = time;
		if (country !== this.lockedCountry) this.lockedCountry = null;
		if (!country || country === this.lockedCountry) { this.pending = null; return { progress: 0 }; }
		if (this.pending?.country !== country) this.pending = { country, started: time };
		const progress = Math.min(1, (time - this.pending.started) / COUNTRY_DWELL_MS);
		if (progress < 1) return { progress };
		this.lockedCountry = country; this.pending = null;
		return { progress: 1, country };
	}
}
