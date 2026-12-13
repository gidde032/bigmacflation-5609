<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { base } from '$app/paths';
	import * as d3 from 'd3';
	import { feature } from 'topojson-client';
	import worldTopologyJson from 'world-atlas/countries-110m.json';
	import type { Feature, FeatureCollection, GeoJsonProperties, Geometry } from 'geojson';
	import type { GeometryCollection, Topology } from 'topojson-specification';
	import { bigMacsPerDay, change, colourValue, type AffordabilityRow } from '$lib/affordability';
	import { validAffordability, type ExplorationRow, type LinkedChartState } from '$lib/exploration';
	import { HIGHLIGHT_COLORS } from '$lib/priceStory';
	import { HandTracking, type TrackingFrame } from '$lib/handTracking';
	import { HandGestures, HandIdentity, CountryDwell, HAND_CONNECTIONS, cameraPoint, pinchRatio, distance, midpoint, type Point, type GestureResult } from '$lib/handGestures';
	import {
		CALLOUTS,
		CALLOUT_IN_MS,
		CALLOUT_OUT_MS,
		CALLOUT_STAGGER_MS,
		CAMERA_MS,
		CONTROLS_MS,
		EXPLORE_FILL_MS,
		FILL_MS,
		STAGES,
		STORY_END,
		STORY_START,
		groupOf,
		isRevealedIn,
		placeLabel,
		planTransition,
		revealDelay,
		revealOrder,
		stageView,
		type Camera,
		type RevealGroup,
		type StageView,
		type StoryState
	} from '$lib/affordabilityStory';

	type Props = {
		/** Story step from the scrollytelling; null is explore mode with the full controls. */
		storyStep?: StoryState | null;
		linked?: LinkedChartState;
		dataRows?: ExplorationRow[];
		onCountryToggle?: (country: string) => void;
		onCountryHover?: (country: string | null) => void;
	};

	let { storyStep = null, linked, dataRows, onCountryToggle, onCountryHover }: Props = $props();
	const instanceId = $props.id();
	let titleId = $derived(linked ? `${instanceId}-map-title` : 'affordability-map-title');
	let descriptionId = $derived(linked ? `${instanceId}-map-description` : 'affordability-map-description');
	let headingId = $derived(linked ? `${instanceId}-map-heading` : 'affordability-chart-title');
	let hatchId = $derived(linked ? `${instanceId}-euro-hatch` : 'euro-member-hatch');

	type Entity = {
		code: string;
		name: string;
		region: string;
		start: AffordabilityRow | undefined;
		end: AffordabilityRow | undefined;
		hasData: boolean;
	};

	type MapCountry = Entity & {
		feature: Feature<Geometry, GeoJsonProperties>;
		isEuroMember: boolean;
	};

	type MapMarker = Entity & {
		coordinates: [number, number];
		labelDx: number;
		labelDy: number;
		anchor: 'start' | 'end';
		overviewLabelDx: number;
		overviewLabelDy: number;
		overviewAnchor: 'start' | 'end';
	};

	type TooltipDetails = {
		name: string;
		price?: string;
		gdp?: string;
		bigMacs?: string;
		change?: string;
		note?: string;
		label: string;
	};

	const width = 720;
	const mapHeight = 352;
	const mapExtent: [[number, number], [number, number]] = [[0, 0], [width, mapHeight]];
	const neutral = '#e6e3dc';
	const euroMembers = new Set([
		'040', '056', '100', '191', '196', '233', '246', '250', '276', '300', '372', '380',
		'428', '440', '442', '470', '528', '620', '703', '705', '724'
	]);
	const markerSpecs = [
		{
			code: '',
			name: 'Euro area',
			coordinates: [10, 50.5] as [number, number],
			labelDx: 9,
			labelDy: -8,
			anchor: 'start' as const,
			overviewLabelDx: -62,
			overviewLabelDy: 32,
			overviewAnchor: 'end' as const
		},
		{
			code: '344',
			name: 'Hong Kong',
			coordinates: [114.17, 22.32] as [number, number],
			labelDx: -9,
			labelDy: -9,
			anchor: 'end' as const,
			overviewLabelDx: 34,
			overviewLabelDy: 22,
			overviewAnchor: 'start' as const
		},
		{
			code: '702',
			name: 'Singapore',
			coordinates: [103.82, 1.35] as [number, number],
			labelDx: 9,
			labelDy: 13,
			anchor: 'start' as const,
			overviewLabelDx: -32,
			overviewLabelDy: 12,
			overviewAnchor: 'end' as const
		}
	];
	const years = d3.range(2000, 2027);
	const formatter = d3.format(',.2f');
	const oneDecimal = d3.format('.1f');
	const percent = d3.format('+.1%');
	const colorScale = d3.scaleDiverging(d3.interpolatePiYG).domain([-1, 0, 1]).clamp(true);
	const topology = worldTopologyJson as unknown as Topology;
	const countryCollection = topology.objects.countries as GeometryCollection;
	const featureCollection = feature(topology, countryCollection) as FeatureCollection<Geometry, GeoJsonProperties>;
	const countryFeatures = featureCollection.features.filter(
		(country) => String(country.id).padStart(3, '0') !== '010'
	) as Feature<Geometry, GeoJsonProperties>[];
	const projection = d3.geoNaturalEarth1().fitExtent(
		[[12, 10], [width - 12, mapHeight - 16]],
		{ type: 'FeatureCollection', features: countryFeatures }
	);
	const geoPath = d3.geoPath(projection);

	let ownRows = $state<AffordabilityRow[]>([]);
	let rows = $derived<AffordabilityRow[]>(linked ? (dataRows ?? []).filter(validAffordability) : ownRows);
	let loading = $state(true);
	let loadError = $state(false);
	let startYear = $state(2004);
	let endYear = $state(2024);
	let stage = $state<HTMLDivElement>();
	let svgElement = $state<SVGSVGElement>();
	let zoomTransform = $state(d3.zoomIdentity);
	let zoomBehavior: d3.ZoomBehavior<SVGSVGElement, unknown> | undefined;
	let zoomReady = $state(false);
	let reducedMotion = $state(false);
	let selectedCountry = $state<string | null>(null);
	let handHovered = $state<string | null>(null);
	let figureElement: HTMLElement;
	let videoElement: HTMLVideoElement;
	let handCanvas: HTMLCanvasElement;
	let enlargeButton = $state<HTMLButtonElement>();
	let cameraEnabled = $state(false);
	let cameraStatus = $state('');
	let cameraError = $state('');
	let gestureMode = $state<GestureResult['mode']>('idle');
	let dwellProgress = $state(0);
	let trackingFrames = $state(0);
	let showSkeleton = $state(true);
	let mapOpacity = $state(0.8);
	let enlarged = $state(false);
	let tracking: HandTracking | undefined;
	let staleHands: ReturnType<typeof setTimeout> | undefined;
	const gestures = new HandGestures();
	const dwell = new CountryDwell();
	const identities = new HandIdentity();
	const gestureLabels = { idle: 'No hand detected — show an open hand', pointing: 'Pointing — hold over a country for 1.2 seconds to select', pinching: 'Pinching — move to pan', panning: 'Panning', zooming: 'Zooming', release: 'Release your pinch to continue' };
	let pinnedTip = $state(false);
	// A place tooltip keeps its entity, so its details follow the story stage while it stays open.
	let tip = $state<{ x: number; y: number; flipX: boolean; flipY: boolean; entity?: Entity; details: TooltipDetails } | null>(null);
	let tipDetails = $derived(tip ? (tip.entity ? tooltipDetails(entityFor(tip.entity.code, tip.entity.name)) : tip.details) : null);

	function clearHands() {
		clearTimeout(staleHands);
		dwell.cancel(); dwellProgress = 0;
		gestures.reset(); identities.reset(); handHovered = null; gestureMode = 'idle';
		handCanvas?.getContext('2d')?.clearRect(0, 0, handCanvas.width, handCanvas.height);
		if (!pinnedTip) hideTip();
	}
	function stopCamera(message = '') {
		tracking?.stop(); clearHands(); dwell.reset(); cameraEnabled = false; cameraStatus = message;
	}
	function startCamera() {
		if (storyMode || linked) return;
		cameraError = ''; cameraEnabled = true; trackingFrames = 0;
		tracking ??= new HandTracking(videoElement, base + '/handtracking', {
			onState: (state) => {
				cameraStatus = { camera: 'Waiting for camera permission…', model: 'Loading hand tracking…', running: '', paused: 'Tracking paused while this tab is hidden' }[state];
			},
			onFrame: trackingFrame,
			onError: (message) => { stopCamera(); cameraError = message; }
		});
		void tracking.start();
	}

	function svgPoint(point: Point): Point | undefined {
		const matrix = svgElement?.getScreenCTM();
		if (!matrix || !handCanvas) return;
		const box = handCanvas.getBoundingClientRect();
		const result = new DOMPoint(box.left + point.x, box.top + point.y).matrixTransform(matrix.inverse());
		return { x: result.x, y: result.y };
	}
	function handTarget(point: Point): MapCountry | MapMarker | null | undefined {
		if (!svgElement) return;
		const box = handCanvas.getBoundingClientRect();
		if (point.x < 0 || point.y < 0 || point.x > box.width || point.y > box.height) return;
		// Skip overlays such as pinned details, so the hand reaches the countries under them.
		const target = document.elementsFromPoint(box.left + point.x, box.top + point.y).find((item) => svgElement!.contains(item));
		if (!target) return;
		const element = target.closest('.country-shape.interactive, .map-marker');
		if (!element) return null;
		const name = element.getAttribute('data-country');
		return markers.find((item) => item.name === name) ?? mapCountries.find((item) => item.name === name) ?? null;
	}
	function previewHand(point: Point | null) {
		const entity = point ? handTarget(point) : null;
		handHovered = entity?.name ?? null;
		if (pinnedTip) return entity;
		if (!entity || !point || !stage) { hideTip(); return entity; }
		const box = handCanvas.getBoundingClientRect();
		const parent = stage.getBoundingClientRect();
		placeTip(box.left + point.x - parent.left, box.top + point.y - parent.top, entity);
		if ('isEuroMember' in entity && entity.isEuroMember && tip) tip = { ...tip, entity: undefined, details: {
			name: entity.name, note: 'Part of the Euro area. See the Euro area marker.', label: `${entity.name}. Part of the Euro area.`
		} };
		return entity;
	}
	function applyHandGesture(result: GestureResult, time: number) {
		gestureMode = result.mode;
		if (result.mode === 'pointing') {
			const target = previewHand(result.cursor);
			const selection = dwell.update(target?.name ?? null, time);
			dwellProgress = selection.progress;
			if (target && selection.country === target.name) toggleStandalone(target, 'isEuroMember' in target && target.isEuroMember);
		} else {
			dwell.cancel(); dwellProgress = 0;
			if (result.mode === 'idle') dwell.reset();
			handHovered = null; hideTip();
		}
		const action = result.action;
		if (!action || !svgElement || !zoomBehavior || storyMode || linked) return;
		d3.select(svgElement).interrupt('map-zoom');
		let transform = zoomTransform;
		if (action.kind === 'pan') {
			const from = svgPoint(action.from), to = svgPoint(action.to);
			if (!from || !to) return;
			transform = d3.zoomIdentity.translate(transform.x + to.x - from.x, transform.y + to.y - from.y).scale(transform.k);
		} else {
			const from = action.from.map(svgPoint), to = action.to.map(svgPoint);
			if (!from[0] || !from[1] || !to[0] || !to[1]) return;
			const span = distance(from[0], from[1]);
			if (span < 12) return;
			const oldCenter = midpoint(from[0], from[1]), center = midpoint(to[0], to[1]);
			const anchor = transform.invert([oldCenter.x, oldCenter.y]);
			const scale = Math.max(1, Math.min(8, transform.k * distance(to[0], to[1]) / span));
			transform = d3.zoomIdentity.translate(center.x - anchor[0] * scale, center.y - anchor[1] * scale).scale(scale);
		}
		d3.select(svgElement).call(zoomBehavior.transform, zoomBehavior.constrain()(transform, mapExtent, mapExtent));
	}
	function trackingFrame(frame: TrackingFrame) {
		if (!cameraEnabled || storyMode || linked || document.hidden) return;
		clearTimeout(staleHands);
		const box = handCanvas.getBoundingClientRect();
		const video = { x: frame.width, y: frame.height }, viewport = { x: box.width, y: box.height };
		if (!video.x || !video.y || !viewport.x || !viewport.y) return;
		const hands = identities.identify(frame.landmarks.filter((landmarks) => landmarks.length === 21));
		const mapped = hands.map((hand) => ({ ...hand, points: hand.landmarks.map((point) => cameraPoint(point, video, viewport)) }));
		const result = gestures.update(mapped.map((hand) => {
			const point = hand.points[8];
			return { id: hand.id, point, pinchRatio: pinchRatio(hand.landmarks, video),
				visible: point.x >= 0 && point.y >= 0 && point.x <= viewport.x && point.y <= viewport.y };
		}), frame.time);
		applyHandGesture(result, frame.time);
		trackingFrames++;
		const ratio = window.devicePixelRatio || 1;
		handCanvas.width = Math.round(box.width * ratio); handCanvas.height = Math.round(box.height * ratio);
		const context = handCanvas.getContext('2d');
		if (context) {
			context.scale(ratio, ratio);
			if (showSkeleton) for (const hand of mapped) {
				context.lineWidth = 2; context.strokeStyle = '#6ee7dc'; context.fillStyle = '#fffdf8';
				context.shadowColor = '#12342d'; context.shadowBlur = 3;
				for (const [a, b] of HAND_CONNECTIONS) {
					context.beginPath(); context.moveTo(hand.points[a].x, hand.points[a].y);
					context.lineTo(hand.points[b].x, hand.points[b].y); context.stroke();
				}
				for (const point of hand.points) { context.beginPath(); context.arc(point.x, point.y, 2.5, 0, 2 * Math.PI); context.fill(); }
			}
			if (result.cursor) {
				context.shadowBlur = 0; context.lineWidth = 3; context.strokeStyle = '#fffdf8';
				context.fillStyle = result.mode === 'zooming' ? '#6d4a9b' : result.mode === 'panning' ? '#bc661e' : '#12664f';
				context.beginPath(); context.arc(result.cursor.x, result.cursor.y, 10, 0, 2 * Math.PI); context.fill(); context.stroke();
				if (dwellProgress > 0) {
					context.lineWidth = 4; context.strokeStyle = 'rgba(255,253,248,.65)';
					context.beginPath(); context.arc(result.cursor.x, result.cursor.y, 17, 0, 2 * Math.PI); context.stroke();
					context.strokeStyle = '#12664f'; context.lineCap = 'round';
					context.beginPath(); context.arc(result.cursor.x, result.cursor.y, 17, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * dwellProgress); context.stroke();
				}
			}
		}
		staleHands = setTimeout(clearHands, 250);
	}

	async function setEnlarged(value: boolean) {
		clearHands();
		if (!value) { figureElement.hidePopover(); enlarged = false; await tick(); enlargeButton?.focus({ preventScroll: true }); return; }
		enlarged = true;
		await tick();
		figureElement.showPopover();
		figureElement.querySelector<HTMLButtonElement>('.enlarge-map')?.focus({ preventScroll: true });
	}
	$effect(() => {
		if (!enlarged) return;
		const overflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		const background: { element: HTMLElement; inert: boolean }[] = [];
		let ancestor: HTMLElement = figureElement;
		while (ancestor.parentElement && ancestor !== document.body) {
			for (const sibling of ancestor.parentElement.children) {
				if (sibling === ancestor || !(sibling instanceof HTMLElement)) continue;
				background.push({ element: sibling, inert: sibling.inert }); sibling.inert = true;
			}
			ancestor = ancestor.parentElement;
		}
		return () => {
			document.documentElement.style.overflow = overflow;
			for (const { element, inert } of background) element.inert = inert;
		};
	});
	$effect(() => {
		if (!cameraAllowed) untrack(() => {
			stopCamera(); if (storyMode) closePinned();
			if (enlarged) void setEnlarged(false);
		});
	});
	onMount(() => {
		const observer = new IntersectionObserver(([entry]) => {
			if (!entry.isIntersecting && cameraEnabled) stopCamera('Camera stopped when the map left view. Start it again to continue.');
		});
		observer.observe(stage!);
		const visibility = () => { clearHands(); tracking?.pause(document.hidden); };
		const resize = () => clearHands();
		document.addEventListener('visibilitychange', visibility);
		const sizing = new ResizeObserver(resize); sizing.observe(handCanvas);
		return () => {
			stopCamera(); observer.disconnect(); sizing.disconnect();
			document.removeEventListener('visibilitychange', visibility);
		};
	});

	onMount(() => {
		const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		const onMotion = () => (reducedMotion = motionQuery.matches);
		onMotion();
		motionQuery.addEventListener('change', onMotion);
		return () => motionQuery.removeEventListener('change', onMotion);
	});

	onMount(async () => {
		if (svgElement) {
			zoomBehavior = d3.zoom<SVGSVGElement, unknown>()
				.extent(mapExtent)
				.translateExtent(mapExtent)
				.scaleExtent([1, 8])
				.filter((event) => {
					// The story drives the camera; drag, wheel, and pinch unlock with the controls.
					if (storyStep) return false;
					if (event.type === 'touchstart') return event.touches.length >= 2;
					if (event.type === 'wheel') return event.ctrlKey || event.metaKey;
					return !event.button && !event.ctrlKey && !event.metaKey;
				})
				.on('zoom', (event) => {
					zoomTransform = event.transform;
					hideTip();
				});
			d3.select(svgElement).call(zoomBehavior).on('dblclick.zoom', null);
			zoomReady = true;
		}

		try {
			if (linked) { loading = false; return; }
			const typedRows = (await d3.csv(base + '/data/bigmac_clean.csv', d3.autoType)) as unknown as Array<
				Omit<AffordabilityRow, 'iso_numeric'> & { iso_numeric: string | number | null }
			>;
			ownRows = typedRows
				.map((row) => ({
					...row,
					// autoType converts leading-zero ISO numerics to numbers; restore the three-digit strings.
					iso_numeric:
						row.iso_numeric === null || row.iso_numeric === ''
							? ''
							: String(row.iso_numeric).padStart(3, '0')
				}))
				.filter(
					(row) =>
						row.name &&
						Number.isFinite(row.date) &&
						Number.isFinite(row.local_price) &&
						row.local_price > 0 &&
						Number.isFinite(row.GDP_local) &&
						row.GDP_local > 0
				);
		} catch {
			loadError = true;
		} finally {
			loading = false;
		}
	});

	type CameraMotion = { duration?: number; delay?: number; ease?: (t: number) => number };

	function transitionTo(transform: d3.ZoomTransform, { duration = 450, delay = 0, ease = d3.easeCubicInOut }: CameraMotion = {}) {
		if (!svgElement || !zoomBehavior) return;
		const constrained = zoomBehavior.constrain()(transform, mapExtent, mapExtent);
		d3.select(svgElement)
			.transition('map-zoom')
			.delay(reducedMotion ? 0 : delay)
			.duration(reducedMotion ? 0 : duration)
			.ease(ease)
			.call(zoomBehavior.transform, constrained);
	}

	function regionTransform(coordinates: [number, number], scale: number): d3.ZoomTransform | undefined {
		const point = projection(coordinates);
		if (!point) return undefined;
		const [x, y] = point;
		return d3.zoomIdentity.translate(width / 2 - x * scale, mapHeight / 2 - y * scale).scale(scale);
	}

	function focusRegion(coordinates: [number, number], scale: number, motion?: CameraMotion) {
		clearHands();
		const transform = regionTransform(coordinates, scale);
		if (transform) transitionTo(transform, motion);
	}

	function cameraTransform(camera: Camera | null): d3.ZoomTransform {
		return (camera && regionTransform(camera.center, camera.k)) ?? d3.zoomIdentity;
	}

	function adjustZoom(factor: number) {
		clearHands();
		const scale = Math.max(1, Math.min(8, zoomTransform.k * factor));
		const center: [number, number] = [width / 2, mapHeight / 2];
		const [x, y] = zoomTransform.invert(center);
		transitionTo(
			d3.zoomIdentity
				.translate(center[0] - x * scale, center[1] - y * scale)
				.scale(scale)
		);
	}

	function resetZoom() {
		clearHands();
		transitionTo(d3.zoomIdentity);
	}

	function resetMapView() {
		pinnedTip = false;
		tip = null;
		resetZoom();
	}

	// Story mode (steps 1–4 and step 5 stage a) always shows 2004 → 2024. Explore mode keeps the
	// reader's own years, so they come back when the reader returns to step 5.
	let storyMode = $derived(storyStep !== null);
	// A boolean, so the effect does not rerun each time the combined view rebuilds `linked`.
	let cameraAllowed = $derived(!storyMode && !linked);
	let shownStart = $derived(storyMode ? STORY_START : linked?.startYear ?? startYear);
	let shownEnd = $derived(storyMode ? STORY_END : linked?.endYear ?? endYear);
	let view = $derived<StageView | null>(storyStep ? stageView(storyStep) : null);

	// Explore mode behaves like stage 5b: everything revealed, world camera, controls shown.
	let plannedView = $derived(view ?? STAGES['5b']);

	// Plan each change so one thing moves at a time, even when the reader skips stages:
	// leaving callouts/controls, then fills, then the camera, then entering controls/callouts.
	// `previousView` is the view of the last plan; the camera effect reads `plan` on every change.
	let previousView: StageView | null = null;
	let plan = $derived.by(() => {
		const next = plannedView;
		// Read the explore years every time: a year change re-plans to zero delays.
		const ownYears = startYear !== STORY_START || endYear !== STORY_END;
		const fromExplore = previousView?.controls === true && !next.controls;
		const hidden = {
			fillChanges: fromExplore && ownYears,
			cameraMoves: fromExplore && untrack(() => zoomTransform.k !== 1 || zoomTransform.x !== 0 || zoomTransform.y !== 0)
		};
		const result = planTransition(previousView, next, reducedMotion, hidden);
		previousView = next;
		return result;
	});

	// Camera (View Transformation): one d3 zoom transition per stage change.
	let lastCamera: string | undefined;
	$effect(() => {
		const { cameraDelay } = plan;
		if (!zoomReady) return;
		const motion = { duration: CAMERA_MS, delay: cameraDelay, ease: d3.easeCubicInOut };
		if (!view) {
			// Unlocking always starts from the world view, even if the reader skipped stage 5a.
			if (lastCamera !== undefined && lastCamera !== 'null') transitionTo(d3.zoomIdentity, motion);
			lastCamera = undefined;
			return;
		}
		const key = JSON.stringify(view.camera);
		if (key === lastCamera) return;
		lastCamera = key;
		transitionTo(cameraTransform(view.camera), motion);
	});

	let validRange = $derived(shownStart < shownEnd);
	let rowsByCode = $derived(d3.group(rows, (row) => row.iso_numeric));

	function entityFor(code: string, fallbackName = ''): Entity {
		const matches = rowsByCode.get(code) ?? [];
		const sample = matches[0];
		return {
			code,
			name: sample?.name ?? fallbackName,
			region: sample?.region ?? '',
			start: matches.find((row) => row.date === shownStart),
			end: matches.find((row) => row.date === shownEnd),
			hasData: matches.length > 0
		};
	}

	let mapCountries = $derived(
		countryFeatures.map((country, index) => {
			const code = country.id == null ? `shape-${index}` : String(country.id).padStart(3, '0');
			const fallbackName = String(country.properties?.name ?? '');
			return {
				...entityFor(code, fallbackName),
				feature: country,
				isEuroMember: euroMembers.has(code)
			} satisfies MapCountry;
		})
	);

	let markers = $derived(
		markerSpecs.map((marker) => ({ ...entityFor(marker.code, marker.name), ...marker }))
	);

	function selectionColor(name: string) {
		return (linked ? linked.selectedCountry === name : !storyMode && selectedCountry === name) ? HIGHLIGHT_COLORS[0] : null;
	}
	let visibilityPath = $derived.by(() => {
		const [x, y] = projection.translate();
		const cameraProjection = d3.geoNaturalEarth1()
			.scale(projection.scale() * zoomTransform.k)
			.translate([x * zoomTransform.k + zoomTransform.x, y * zoomTransform.k + zoomTransform.y])
			.clipExtent(mapExtent);
		return d3.geoPath(cameraProjection);
	});
	function mapEntityVisible(entity: MapCountry | MapMarker) {
		if (!linked && storyMode) return true;
		if ('coordinates' in entity) {
			const point = projection(entity.coordinates);
			if (!point) return false;
			const [x, y] = zoomTransform.apply(point);
			return x >= 0 && x <= width && y >= 0 && y <= mapHeight;
		}
		// A bounding box can overlap the camera even when no land is inside it.
		return visibilityPath.area(entity.feature) > 0;
	}
	function linkedCamera() {
		if (!linked) return;
		const marker = markers.find((item) => item.name === linked.selectedCountry);
		if (marker) { focusRegion(marker.coordinates, 6); return; }
		const country = mapCountries.find((item) => item.name === linked.selectedCountry);
		if (country) {
			const [[x0, y0], [x1, y1]] = geoPath.bounds(country.feature);
			const scale = Math.min(7, Math.max(1.5, .75 / Math.max((x1 - x0) / width, (y1 - y0) / mapHeight)));
			focusRegion(d3.geoCentroid(country.feature), scale);
			return;
		}
		const cameras: Record<string, { center: [number, number]; scale: number }> = {
			Americas: { center: [-80, 10], scale: 2 },
			'Europe': { center: [15, 52], scale: 3.8 },
			'Asia-Pacific': { center: [112, 15], scale: 2.4 },
			'Middle East & Africa': { center: [25, 8], scale: 2.2 }
		};
		const camera = cameras[linked.region];
		if (camera) focusRegion(camera.center, camera.scale);
		else resetZoom();
	}
	let lastLinkedCamera = -1;
	let lastReset = -1;
	$effect(() => {
		if (!linked || !zoomReady) return;
		const version = linked.cameraVersion;
		const reset = linked.resetVersion;
		if (reset !== lastReset) {
			lastReset = reset;
			untrack(() => { pinnedTip = false; hideTip(); });
		}
		if (version === lastLinkedCamera) return;
		lastLinkedCamera = version;
		// Only explicit selection/region actions move the camera; year changes preserve gestures.
		untrack(linkedCamera);
	});

	let lastLinkedSelection: string | null = null;
	$effect(() => {
		if (!linked || !zoomReady) return;
		const country = linked.selectedCountry;
		if (country === lastLinkedSelection) return;
		lastLinkedSelection = country;
		// Tooltip dismissal is local. Only a new selection reopens pinned details;
		// year changes resolve fresh values through tipDetails without camera motion.
		untrack(() => {
			closePinned();
			if (!country) return;
			const entity = markers.find((item) => item.name === country) ?? mapCountries.find((item) => item.name === country);
			if (entity) { placeTip(0, 0, entity); pinnedTip = true; }
		});
	});

	function entityColor(entity: Entity): string {
		if (!validRange || !entity.start || !entity.end) return neutral;
		return colorScale(colourValue(bigMacsPerDay(entity.start), bigMacsPerDay(entity.end)));
	}

	function entityChange(entity: Entity): number | undefined {
		if (!entity.start || !entity.end) return undefined;
		return change(bigMacsPerDay(entity.start), bigMacsPerDay(entity.end));
	}

	// Filtering: in the story, a group's places reveal their colour; the rest stay neutral.
	let revealRanks = $derived.by(() => {
		const entities = [...mapCountries.filter((country) => !country.isEuroMember), ...markers]
			.filter((entity) => entity.hasData)
			.map((entity) => ({ name: entity.name, change: entityChange(entity) }));
		const ranks = new Map<RevealGroup, Map<string, number>>();
		for (const group of ['easier', 'harder'] as const) ranks.set(group, revealOrder(entities, group));
		return ranks;
	});

	function isRevealed(entity: Entity): boolean {
		return isRevealedIn(view, entityChange(entity));
	}

	function fillFor(entity: Entity): string {
		return isRevealed(entity) ? entityColor(entity) : neutral;
	}

	/**
	 * Fill delay (ms): wait for leaving elements, then in the story stagger revealed places by
	 * rank / (n − 1) × 800 ms. Explore mode has no stagger; plain year changes have no delay.
	 */
	function fillDelay(entity: Entity): number {
		if (reducedMotion) return 0;
		if (!view || !isRevealed(entity)) return plan.fillDelay;
		const group = groupOf(entityChange(entity));
		const ranks = group ? revealRanks.get(group) : undefined;
		const rank = ranks?.get(entity.name);
		if (!ranks || rank === undefined) return plan.fillDelay;
		return plan.fillDelay + revealDelay(rank, ranks.size);
	}

	let fillDuration = $derived(reducedMotion ? 0 : storyMode ? FILL_MS : EXPLORE_FILL_MS);
	let calloutDuration = $derived(reducedMotion ? 0 : CALLOUT_IN_MS);
	let calloutOutDuration = $derived(reducedMotion ? 0 : CALLOUT_OUT_MS);
	let controlsDuration = $derived(reducedMotion ? 0 : CONTROLS_MS);

	// Annotations: callouts for the current stage, placed in screen space over the zoomed map.
	let callouts = $derived(
		(view?.callouts ?? []).map((id, index) => {
			const callout = CALLOUTS[id];
			const point = projection(callout.coordinates) ?? [0, 0];
			const [x, y] = zoomTransform.apply(point);
			return {
				...callout,
				left: (x / width) * 100,
				top: (y / mapHeight) * 100,
				length: Math.hypot(callout.dx, callout.dy),
				angle: Math.atan2(callout.dy, callout.dx),
				delay: reducedMotion ? 0 : plan.calloutDelay + index * CALLOUT_STAGGER_MS
			};
		})
	);

	function missing(year: number) {
		return `No data for ${year}`;
	}

	function valueAt<T>(row: AffordabilityRow | undefined, year: number, value: (row: AffordabilityRow) => T, format: (value: T) => string) {
		return row ? format(value(row)) : missing(year);
	}

	function percentChange(entity: Entity): number | undefined {
		if (!entity.start || !entity.end) return undefined;
		return change(bigMacsPerDay(entity.start), bigMacsPerDay(entity.end)) - 1;
	}

	function changeText(entity: Entity): string {
		const delta = percentChange(entity);
		if (!validRange) return 'Choose an end year after the start year.';
		if (delta === undefined) return missing(entity.start ? shownEnd : shownStart);
		if (delta === 0) return '0.0% no change';
		return `${percent(delta)} ${delta >= 0 ? 'easier' : 'harder'}`;
	}

	function tooltipDetails(entity: Entity): TooltipDetails {
		const currency = entity.start?.currency_code ?? entity.end?.currency_code ?? '';
		const currencyLabel = currency ? ` (${currency})` : '';
		const yearRange = `${shownStart} → ${shownEnd}`;
		const price = `${yearRange}: ${valueAt(entity.start, shownStart, (row) => row.local_price, formatter)} → ${valueAt(entity.end, shownEnd, (row) => row.local_price, formatter)}${currencyLabel}`;
		const gdp = `${yearRange}: ${valueAt(entity.start, shownStart, (row) => row.GDP_local / 365, formatter)} → ${valueAt(entity.end, shownEnd, (row) => row.GDP_local / 365, formatter)}${currencyLabel}`;
		const bigMacs = `${yearRange}: ${valueAt(entity.start, shownStart, bigMacsPerDay, oneDecimal)} → ${valueAt(entity.end, shownEnd, bigMacsPerDay, oneDecimal)}`;
		// An unrevealed place in the story keeps its change hidden until its group fades in.
		const summary = { name: entity.name, price, gdp, bigMacs, change: isRevealed(entity) ? changeText(entity) : undefined };
		const note = linked && !linked.comparableCountries.includes(entity.name)
			? `Not comparable across all three charts for ${shownStart}–${shownEnd}: price, affordability, or CPI coverage is incomplete. Available affordability values are shown here.`
			: undefined;
		return { ...summary, note, label: placeLabel(summary) + (note ? ` ${note}` : '') };
	}

	function entityLabel(entity: Entity): string {
		return tooltipDetails(entity).label;
	}

	function placeTip(x: number, y: number, entity: Entity) {
		if (!stage) return;
		tip = {
			x,
			y,
			flipX: x > stage.clientWidth * 0.56,
			flipY: y > stage.clientHeight * 0.64,
			entity,
			details: tooltipDetails(entity)
		};
	}

	function showPointerTip(event: PointerEvent, entity: Entity) {
		onCountryHover?.(entity.name);
		if (pinnedTip) return;
		if (!stage) return;
		const [x, y] = d3.pointer(event, stage);
		placeTip(x, y, entity);
	}

	function showFocusTip(event: FocusEvent, entity: Entity) {
		onCountryHover?.(entity.name);
		if (pinnedTip) return;
		const target = event.currentTarget as SVGElement;
		if (!stage || !target.matches(':focus-visible')) return;
		const targetBox = target.getBoundingClientRect();
		const stageBox = stage.getBoundingClientRect();
		placeTip(targetBox.left + targetBox.width / 2 - stageBox.left, targetBox.top + targetBox.height / 2 - stageBox.top, entity);
	}

	function showMemberTip(event: PointerEvent | FocusEvent, name: string) {
		if (pinnedTip) return;
		const message = 'Part of the Euro area. See the Euro area marker.';
		const target = event.currentTarget as SVGElement;
		const details: TooltipDetails = { name, note: message, label: `${name}. ${message}` };
		if (event instanceof PointerEvent && stage) {
			const [x, y] = d3.pointer(event, stage);
			tip = {
				x,
				y,
				flipX: x > stage.clientWidth * 0.56,
				flipY: y > stage.clientHeight * 0.64,
				details
			};
		} else if (stage && target.matches(':focus-visible')) {
			const targetBox = target.getBoundingClientRect();
			const stageBox = stage.getBoundingClientRect();
			const x = targetBox.left + targetBox.width / 2 - stageBox.left;
			const y = targetBox.top + targetBox.height / 2 - stageBox.top;
			tip = {
				x,
				y,
				flipX: x > stage.clientWidth * 0.56,
				flipY: y > stage.clientHeight * 0.64,
				details
			};
		}
	}

	function hideTip() {
		if (pinnedTip) return;
		tip = null;
	}
	function leaveCountry() { hideTip(); onCountryHover?.(null); }
	function closePinned() { pinnedTip = false; tip = null; onCountryHover?.(null); }
	function toggleStandalone(entity: Entity, member = false) {
		if (storyMode || linked) return;
		closePinned();
		if (selectedCountry === entity.name) { selectedCountry = null; return; }
		selectedCountry = entity.name;
		placeTip(0, 0, entity);
		if (member) tip = { x: 0, y: 0, flipX: false, flipY: false, details: {
			name: entity.name, note: 'Part of the Euro area. See the Euro area marker.', label: `${entity.name}. Part of the Euro area.`
		} };
		pinnedTip = true;
	}
	function clickCountry(event: MouseEvent | KeyboardEvent, entity: Entity) {
		if (event instanceof MouseEvent && event.defaultPrevented) return;
		if (!linked) { clearHands(); toggleStandalone(entity); return; }
		// Comparable countries use the shared selection lifecycle. Informational
		// countries can open details without replacing a valid shared selection.
		if (!linked.comparableCountries.includes(entity.name)) {
			closePinned();
			placeTip(0, 0, entity);
			pinnedTip = true;
		}
		onCountryToggle?.(entity.name);
	}
	function clickMember(event: MouseEvent | KeyboardEvent, name: string) {
		if (event instanceof MouseEvent && event.defaultPrevented) return;
		if (!linked) {
			clearHands();
			const member = mapCountries.find((country) => country.name === name);
			if (member) toggleStandalone(member, true);
			return;
		}
		closePinned();
		tip = { x: 0, y: 0, flipX: false, flipY: false, details: {
			name, note: 'Part of the Euro area. The Euro area marker has affordability values; CPI data is unavailable for a shared comparison.', label: `${name}. Part of the Euro area.`
		} };
		pinnedTip = true;
	}
	function countryKey(event: KeyboardEvent, entity: Entity, member = false) {
		if (event.key === 'Escape') { closePinned(); return; }
		if (storyMode || (event.key !== 'Enter' && event.key !== ' ')) return;
		event.preventDefault();
		if (member) clickMember(event, entity.name); else clickCountry(event, entity);
	}
	function mapKey(event: KeyboardEvent) {
		if (event.defaultPrevented) return;
		if (event.key === 'Escape') {
			if (enlarged) { event.preventDefault(); void setEnlarged(false); }
			else { clearHands(); closePinned(); }
		}
		if (event.key === 'Tab' && enlarged) {
			const items = [...figureElement.querySelectorAll<HTMLElement>('button, select, input, summary, a[href], [tabindex="0"]')]
				.filter((item) => !item.hasAttribute('disabled') && item.getBoundingClientRect().height > 0);
			const first = items[0], last = items.at(-1);
			if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
			else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
		}
	}
	function interruptCamera(event: MouseEvent | WheelEvent | TouchEvent) {
		if (storyStep || !svgElement) return;
		if (event instanceof WheelEvent && !event.ctrlKey && !event.metaKey) return;
		if ('touches' in event && event.touches.length < 2) return;
		if (event.type === 'mousedown' && 'button' in event && (event.button || event.ctrlKey || event.metaKey)) return;
		clearHands();
		// Interrupt before d3 handles the gesture: an already-active transition means
		// d3 does not emit another zoom start event for the arriving wheel/drag gesture.
		d3.select(svgElement).interrupt('map-zoom');
	}
	function mapBackgroundClick(event: MouseEvent) {
		if (storyMode || event.defaultPrevented) return;
		if (!(event.target as Element).closest('.country-shape.interactive, .map-marker')) closePinned();
	}

	let tableRows = $derived(
		[...rowsByCode.entries()]
			.map(([code, matches]) => entityFor(code, matches[0]?.name ?? ''))
			.sort((a, b) => {
				const aChange = percentChange(a);
				const bChange = percentChange(b);
				if (aChange === undefined) return bChange === undefined ? a.name.localeCompare(b.name) : 1;
				if (bChange === undefined) return -1;
				return bChange - aChange || a.name.localeCompare(b.name);
			})
	);
</script>

<svelte:window onkeydown={mapKey} />

<figure
	bind:this={figureElement}
	class="affordability-frame"
	class:story-mode={storyMode}
	class:linked-mode={!!linked}
	class:enlarged
	popover={enlarged ? 'manual' : undefined}
	role={enlarged ? 'dialog' : undefined}
	aria-modal={enlarged ? 'true' : undefined}
	aria-labelledby={headingId}
	style:--fill-duration="{fillDuration}ms"
>
	<div class="map-head">
		<div>
			<p class="map-overline">AFFORDABILITY · BIG MACS PER DAY</p>
			<h3 id={headingId}>How many Big Macs a day of GDP per capita buys</h3>
		</div>
		{#if !storyMode && !linked}
		<div class="map-controls" role="group"
			aria-label="Choose map years"
			in:fade={{ duration: controlsDuration, delay: plan.controlsDelay }}
			out:fade={{ duration: controlsDuration }}
		>
			<div class="map-control">
				<label for="affordability-start">Start year</label>
				<select id="affordability-start" bind:value={startYear} onchange={clearHands} onkeydown={clearHands}>
					{#each years as year}
						<option value={year}>{year}</option>
					{/each}
				</select>
			</div>
			<div class="map-control">
				<label for="affordability-end">End year</label>
				<select id="affordability-end" bind:value={endYear} onchange={clearHands} onkeydown={clearHands}>
					{#each years as year}
						<option value={year}>{year}</option>
					{/each}
				</select>
			</div>
		</div>
		{/if}
	</div>

	{#if !storyMode && !linked}
		<div class="hand-controls" role="group" aria-label="Camera map controls">
			<button class="camera-toggle" type="button" aria-pressed={cameraEnabled} onclick={() => cameraEnabled ? stopCamera() : startCamera()}>
				{cameraEnabled ? 'Stop camera' : cameraError ? 'Retry camera' : 'Use hand controls'}
			</button>
			<button bind:this={enlargeButton} class="enlarge-map" type="button" aria-expanded={enlarged} onclick={() => setEnlarged(!enlarged)}>
				{enlarged ? 'Return to inline map' : 'Enlarge map'}
			</button>
			{#if cameraEnabled}
				<label class="skeleton-control"><input type="checkbox" bind:checked={showSkeleton} onchange={clearHands} /> Show hand skeleton</label>
				<label class="opacity-control">Map opacity <input type="range" min="0.4" max="1" step="0.05" bind:value={mapOpacity} oninput={clearHands} /></label>
			{/if}
		</div>
		{#if cameraError}<p class="camera-message error" role="alert">{cameraError}</p>{:else if cameraStatus}
			<p class="camera-message" role="status">{cameraStatus}</p>
		{/if}
	{/if}

	<div class="map-stage" bind:this={stage}>
		{#if !storyMode}
			<div
				class="map-zoom-controls"
				in:fade={{ duration: controlsDuration, delay: plan.controlsDelay }}
				out:fade={{ duration: controlsDuration }}
			>
				{#if !linked}
					<button type="button" onclick={() => focusRegion([15, 52], 4.5)}>Europe</button>
					<button type="button" onclick={() => focusRegion([112, 24], 3.8)}>East Asia</button>
				{/if}
				<button type="button" onclick={() => adjustZoom(1.5)}>Zoom in</button>
				<button type="button" onclick={() => adjustZoom(1 / 1.5)}>Zoom out</button>
				<button type="button" onclick={linked ? resetMapView : resetZoom}>{linked ? 'Reset map view' : 'Reset'}</button>
			</div>
		{/if}
		<div class="map-canvas" class:camera-active={cameraEnabled}>
			<video bind:this={videoElement} class="camera-video" class:active={cameraEnabled} muted playsinline aria-hidden="true"></video>
		<!-- Delegate ocean/background dismissal; interactive country descendants own activation. -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<svg
			bind:this={svgElement}
			viewBox="0 0 {width} {mapHeight}"
			preserveAspectRatio={linked ? 'xMidYMin meet' : 'xMidYMid meet'}
			class="world-map"
			style:opacity={cameraEnabled ? mapOpacity : 1}
			role="group"
			aria-labelledby={`${titleId} ${descriptionId}`}
			onclick={mapBackgroundClick}
			onkeydown={mapKey}
			onmousedowncapture={interruptCamera}
			onwheelcapture={interruptCamera}
			ontouchstartcapture={interruptCamera}
		>
			<title id={titleId}>Change in Big Macs affordable per day from {shownStart} to {shownEnd}</title>
			<desc id={descriptionId}>
				Countries are colored by the change in Big Macs that a day of local GDP per capita can buy. Green means easier to afford; pink means harder. Grey marks missing data. Focus or hover a country for details.
			</desc>
			<defs>
				<pattern
					id={hatchId}
					width={7 / zoomTransform.k}
					height={7 / zoomTransform.k}
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<rect width={7 / zoomTransform.k} height={7 / zoomTransform.k} fill={neutral} />
					<path
						d="M0 0V{7 / zoomTransform.k}"
						stroke="#b4ad9f"
						stroke-opacity=".7"
						stroke-width={2 / zoomTransform.k}
					/>
				</pattern>
			</defs>
			<g class="map-content" transform={zoomTransform.toString()}>
				<g class="country-layer">
					{#each mapCountries as country (country.code)}
						{@const focusable = country.hasData || country.isEuroMember}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<path
							class="country-shape"
							data-country={country.name}
							class:interactive={focusable}
							class:selected={!!selectionColor(country.name)}
							class:linked-hover={linked?.hoveredCountry === country.name || handHovered === country.name}
							d={geoPath(country.feature) ?? ''}
							style:fill={country.isEuroMember ? `url(#${hatchId})` : fillFor(country)}
							style:transition-delay="{country.isEuroMember ? 0 : fillDelay(country)}ms"
							stroke={selectionColor(country.name) ?? (country.hasData || country.isEuroMember ? '#a9a59b' : '#d3d0c8')}
							stroke-width={selectionColor(country.name) ? 2 : country.hasData || country.isEuroMember ? 0.65 : 0.5}
							role={focusable ? linked || !storyMode ? 'button' : 'img' : undefined}
							aria-pressed={(linked || !storyMode) && focusable ? !!selectionColor(country.name) : undefined}
							tabindex={focusable && mapEntityVisible(country) ? 0 : -1}
							aria-label={country.isEuroMember ? `${country.name}. Part of the Euro area. See the Euro area marker.` : focusable ? entityLabel(country) : undefined}
							onpointerenter={focusable ? (event) => (country.isEuroMember ? showMemberTip(event, country.name) : showPointerTip(event, country)) : undefined}
							onpointermove={focusable ? (event) => (country.isEuroMember ? showMemberTip(event, country.name) : showPointerTip(event, country)) : undefined}
							onpointerleave={focusable ? leaveCountry : undefined}
							onfocus={focusable ? (event) => (country.isEuroMember ? showMemberTip(event, country.name) : showFocusTip(event, country)) : undefined}
							onblur={focusable ? leaveCountry : undefined}
							onclick={(linked || !storyMode) && focusable ? (event) => country.isEuroMember ? clickMember(event, country.name) : clickCountry(event, country) : undefined}
							onkeydown={(event) => countryKey(event, country, country.isEuroMember)}
						/>
					{/each}
				</g>
				<g class="marker-layer">
					{#each markers as marker (marker.code || marker.name)}
						{@const point = projection(marker.coordinates)}
						{@const overview = zoomTransform.k <= 1.001}
						{@const labelDx = overview ? marker.overviewLabelDx : marker.labelDx}
						{@const labelDy = overview ? marker.overviewLabelDy : marker.labelDy}
						{@const labelAnchor = overview ? marker.overviewAnchor : marker.anchor}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<g
							class="map-marker"
							data-country={marker.name}
							class:linked-hover={linked?.hoveredCountry === marker.name || handHovered === marker.name}
							class:interactive={true}
							transform="translate({point?.[0] ?? 0},{point?.[1] ?? 0})"
							role={linked || !storyMode ? 'button' : 'img'}
							aria-pressed={linked || !storyMode ? !!selectionColor(marker.name) : undefined}
							tabindex={mapEntityVisible(marker) ? 0 : -1}
							aria-label={entityLabel(marker)}
							onpointerenter={(event) => showPointerTip(event, marker)}
							onpointermove={(event) => showPointerTip(event, marker)}
							onpointerleave={leaveCountry}
							onfocus={(event) => showFocusTip(event, marker)}
							onblur={leaveCountry}
							onclick={linked || !storyMode ? (event) => clickCountry(event, marker) : undefined}
							onkeydown={(event) => countryKey(event, marker)}
						>
							<g class="marker-detail" transform="scale({1 / zoomTransform.k})">
								{#if overview}
									<line
									class="marker-leader"
									x1="0"
									y1="0"
									x2={marker.overviewLabelDx + (marker.overviewAnchor === 'start' ? -4 : 4)}
									y2={marker.overviewLabelDy - 3}
								/>
								{/if}
								<circle
									r="6"
									style:fill={fillFor(marker)}
									style:transition-delay="{fillDelay(marker)}ms"
									stroke={selectionColor(marker.name) ?? '#fffdf8'}
									stroke-width={selectionColor(marker.name) ? 3 : 1.5}
								/>
								<text x={labelDx} y={labelDy} text-anchor={labelAnchor}>{marker.name}</text>
							</g>
						</g>
					{/each}
				</g>
			</g>
		</svg>
		<canvas bind:this={handCanvas} class="hand-canvas" data-tracking-frames={trackingFrames} data-gesture={gestureMode} data-dwell-progress={dwellProgress} aria-hidden="true"></canvas>
		<div class="callout-layer" aria-hidden="true">
			{#each callouts as callout (callout.id)}
				<div
					class="map-callout"
					data-callout={callout.id}
					style:left="{callout.left}%"
					style:top="{callout.top}%"
					in:fly={{ y: -6, duration: calloutDuration, delay: callout.delay }}
					out:fade={{ duration: calloutOutDuration }}
				>
					<span
						class="callout-leader"
						style:width="{callout.length}px"
						style:transform="rotate({callout.angle}rad)"
					></span>
					<span class="callout-dot"></span>
					<span
						class="callout-label"
						class:end={callout.anchor === 'end'}
						style:left="{callout.dx}px"
						style:top="{callout.dy}px">{callout.text}</span
					>
				</div>
			{/each}
		</div>
		</div>
		{#if tip && tipDetails}
			<div
				class="map-tooltip"
				class:pinned={pinnedTip}
				class:flip-x={tip.flipX}
				class:flip-y={tip.flipY}
				style:left="{tip.x}px"
				style:top="{tip.y}px"
				role={pinnedTip ? 'region' : 'tooltip'}
				aria-label={pinnedTip ? `${tipDetails.name} details` : undefined}
			>
				<strong>{tipDetails.name}</strong>
				{#if pinnedTip}<button type="button" class="close-tooltip" onpointerdown={clearHands} onkeydown={clearHands} onclick={closePinned} aria-label="Close country details">×</button>{/if}
				{#if tipDetails.note}
					<p>{tipDetails.note}</p>
				{/if}
				{#if tipDetails.price}
					<p><b>Big Mac local price:</b> {tipDetails.price}</p>
					<p><b>GDP per capita per day:</b> {tipDetails.gdp}</p>
					<p><b>Big Macs per day:</b> {tipDetails.bigMacs}</p>
					{#if tipDetails.change !== undefined}
						<p><b>Change:</b> {tipDetails.change}</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>

	{#if !storyMode && !linked}
		<div class="hand-guide">
			{#if cameraEnabled}
				<p class="gesture-status" role="status">{cameraStatus || gestureLabels[gestureMode]}</p>
				<p><b>Point and hold for 1.2 seconds</b> to select · <b>Move away and return</b> to clear · <b>Pinch and drag</b> to pan · <b>Pinch with both hands</b> and spread/bring together to zoom.</p>
			{:else}
				<p>Try hand controls with your webcam. Camera processing stays on your device; video is never uploaded or recorded.</p>
			{/if}
		</div>
	{/if}

	{#if loading}
		<p class="map-message" role="status">Loading affordability data…</p>
	{:else if loadError}
		<p class="map-message" role="status">Could not load the affordability data.</p>
	{:else if !validRange}
		<p class="map-message" role="status">Choose a start year earlier than the end year to compare affordability.</p>
	{/if}

	<div class="map-legend" aria-label="Map legend">
		<div class="legend-scale" style="--harder: {colorScale(-1)}; --unchanged: {colorScale(0)}; --easier: {colorScale(1)}">
			<div class="legend-heading"><span>Harder to afford</span><span>Easier to afford</span></div>
			<div class="legend-bar" aria-hidden="true"></div>
			<div class="legend-ticks"><span>÷2 or less</span><span>No change</span><span>×2 or more</span></div>
		</div>
		<p class="marker-legend"><span aria-hidden="true">●</span> Value with no country shape on this map</p>
	</div>

	<div class="map-foot">
		{#if linked}<p>Big Macs per day = GDP per capita ÷ 365 ÷ local price. GDP per capita is an average, not a wage.</p>{:else}<p>Affordability = how many Big Macs one day of GDP per capita buys (GDP per capita ÷ 365 ÷ local Big Mac price). GDP per capita is an average, not a wage.</p>{/if}
		{#if storyMode}
			<p>Hover or focus a country for details. The year and zoom controls unlock at the end of the story. Grey means no data.</p>
		{:else if linked}
			<p>Click or press Enter to select; click again to clear. Drag to pan; pinch or Ctrl/⌘ + scroll to zoom. Grey means no data.</p>
		{:else}
			<p>Choose start and end years. Hover or focus for details; click or press Enter to select, and select again to clear. Use Europe or East Asia to zoom, drag to pan, pinch or hold Ctrl/⌘ while scrolling to zoom, and select Reset to return to the world view. Grey means no data.</p>
		{/if}
	</div>

	{#if !linked}
	<details class="map-table">
		<summary>View affordability values as a table</summary>
		<div class="table-scroll">
			<table aria-label="Big Macs per day by country from {shownStart} to {shownEnd}">
				<thead>
					<tr>
						<th scope="col">Country</th>
						<th scope="col">Big Macs per day ({shownStart})</th>
						<th scope="col">Big Macs per day ({shownEnd})</th>
						<th scope="col">Change</th>
						<th scope="col">Region</th>
					</tr>
				</thead>
				<tbody>
					{#each tableRows as entity (entity.code || entity.name)}
						<tr>
							<th scope="row">{entity.name}</th>
							<td>{valueAt(entity.start, shownStart, bigMacsPerDay, oneDecimal)}</td>
							<td>{valueAt(entity.end, shownEnd, bigMacsPerDay, oneDecimal)}</td>
							<td>{changeText(entity)}</td>
							<td>{entity.region}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
	{/if}
</figure>

<style>
	.affordability-frame.enlarged {
		position: fixed; inset: 1rem; margin: auto; width: min(1100px, calc(100vw - 2rem));
		max-height: calc(100dvh - 2rem); box-sizing: border-box; overflow: auto;
		border: 0; box-shadow: 0 16px 60px rgb(0 0 0 / 30%);
	}
	.affordability-frame.enlarged::backdrop { background: rgb(24 28 22 / 72%); }
	.hand-controls, .camera-message, .hand-guide {
		background: var(--paper); border-inline: 1px solid var(--rule); padding: 8px 16px;
	}
	.hand-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
	.hand-controls button {
		min-height: 36px; padding: 7px 10px; border: 1px solid var(--control-border);
		border-radius: 7px; background: var(--paper); color: #392b23; font: inherit; font-size: .75rem; cursor: pointer;
	}
	.hand-controls .camera-toggle { background: #12664f; color: white; border-color: #12664f; font-weight: 700; }
	.hand-controls button:focus-visible, .hand-controls input:focus-visible { outline: 3px solid var(--tomato-contrast); outline-offset: 3px; }
	.hand-controls label { display: flex; align-items: center; gap: 6px; color: #392b23; font-size: .72rem; }
	.opacity-control input { width: 85px; accent-color: #12664f; }
	.skeleton-control input { accent-color: #12664f; }
	.camera-message { margin: 0; color: #392b23; font-size: .78rem; }
	.camera-message.error { color: #8c302a; }
	.hand-guide p { margin: 0; color: #3f4239; font-size: .72rem; line-height: 1.5; }
	.hand-guide .gesture-status { font-weight: 800; color: #12664f; margin-bottom: 4px; }
	.map-canvas { position: relative; isolation: isolate; }
	.map-canvas.camera-active { background: #202c25; }
	.camera-video { display: none; position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center; transform: scaleX(-1); pointer-events: none; opacity: .85; z-index: -1; }
	.camera-video.active { display: block; }
	.hand-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; }
	.camera-active .world-map { background: transparent; }
	.affordability-frame.linked-mode { padding: 6px; border-radius: 12px; box-shadow: none; height: var(--linked-panel-height, 510px); box-sizing: border-box; grid-template-rows: auto minmax(0, 1fr) auto auto; }
	.linked-mode .map-head { min-height: 0; padding: 9px 10px; align-items: flex-start; }
	.linked-mode .map-head h3 { font-size: .95rem; }
	.linked-mode .map-stage { min-height: 0; padding: 0 6px; }
	.linked-mode .map-canvas { height: 100%; width: 100%; min-width: 0; }
	.linked-mode .world-map { height: 100%; }
	.linked-mode .map-legend { padding: 7px 10px; gap: 8px; }
	.linked-mode .map-foot { padding: 7px 10px; }
	.linked-mode .map-foot p { font-size: .67rem; line-height: 1.4; }
	.linked-mode .map-foot p + p { margin-top: 5px; }
	.linked-mode .marker-legend { font-size: .58rem; }
	.country-shape.linked-hover { stroke: #392b23; stroke-width: 2.5; }
	.map-marker.linked-hover circle { stroke: #392b23; stroke-width: 3; }
	.map-tooltip.pinned { left: 12px !important; top: auto !important; bottom: 12px; transform: none !important; width: calc(100% - 24px); box-sizing: border-box; max-width: 24rem; max-height: calc(100% - 60px); overflow: auto; pointer-events: auto; padding-right: 34px; }
	.close-tooltip { position: absolute; right: 6px; top: 5px; background: transparent; border: 0; color: #392b23; font: inherit; font-size: 1.4rem; cursor: pointer; min-width: 28px; min-height: 28px; }
	.close-tooltip:focus-visible { outline: 3px solid var(--tomato-contrast); outline-offset: 2px; }
	.affordability-frame {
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

	.map-head,
	.map-stage,
	.map-legend,
	.map-foot,
	.map-table {
		background: var(--paper);
		border-inline: 1px solid var(--rule);
	}

	.map-head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 16px;
		padding: 20px 22px 12px;
		border-top: 1px solid var(--rule);
		border-bottom: 0;
		border-radius: 10px 10px 0 0;
	}

	.map-overline {
		margin: 0 0 5px;
		color: var(--text-muted);
		font-size: 0.65rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		line-height: 1.4;
	}

	.map-head h3 {
		max-width: 30rem;
		margin: 0;
		color: #392b23;
		font-size: 1.05rem;
		line-height: 1.25;
	}

	.map-controls {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}

	.map-control {
		display: grid;
		gap: 5px;
	}

	.map-control label {
		color: var(--text-muted);
		font-size: 0.62rem;
		font-weight: 800;
		letter-spacing: 0.07em;
		text-transform: uppercase;
	}

	.map-control select {
		min-width: 7rem;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--control-border);
		border-radius: 8px;
		background-color: var(--paper);
		color: #363d35;
		font: inherit;
		font-size: 0.78rem;
		cursor: pointer;
	}

	.map-control select:focus-visible,
	.map-table summary:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	.map-stage {
		position: relative;
		min-width: 0;
		padding: 0 10px;
		border-bottom: 0;
	}

	.map-zoom-controls {
		position: absolute;
		z-index: 3;
		top: 8px;
		left: 14px;
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
		max-width: calc(100% - 28px);
	}

	.map-zoom-controls button {
		min-height: 30px;
		padding: 0.35rem 0.55rem;
		border: 1px solid #d9d1c2;
		border-radius: 7px;
		background: rgb(255 253 248 / 94%);
		box-shadow: 0 1px 4px rgb(45 35 22 / 12%);
		color: #392b23;
		font: inherit;
		font-size: 0.68rem;
		font-weight: 700;
		cursor: pointer;
	}

	.map-zoom-controls button:hover {
		background: #f4efe5;
	}

	.map-zoom-controls button:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	.world-map {
		display: block;
		width: 100%;
		height: auto;
		overflow: hidden;
		touch-action: pan-y;
	}

	.country-shape {
		vector-effect: non-scaling-stroke;
	}

	/* Update (elements stay in the DOM): fills change through CSS transitions. Story reveals get
	   per-shape delays; explore mode uses a short duration and no stagger. */
	.country-shape,
	.map-marker circle {
		transition-property: fill;
		transition-duration: var(--fill-duration, 150ms);
		transition-timing-function: ease;
	}

	.map-canvas {
		position: relative;
		width: min(100%, calc((100svh - 10rem) * 720 / 352));
		min-width: min(100%, 16rem);
		margin-inline: auto;
		overflow: hidden;
	}

	.callout-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.map-callout {
		position: absolute;
		width: 0;
		height: 0;
	}

	.callout-leader {
		position: absolute;
		top: 0;
		left: 0;
		height: 1.5px;
		background: #392b23;
		transform-origin: 0 50%;
	}

	.callout-dot {
		position: absolute;
		top: -3.5px;
		left: -3.5px;
		width: 7px;
		height: 7px;
		border: 1.5px solid #fffdf8;
		border-radius: 50%;
		background: #392b23;
	}

	.callout-label {
		position: absolute;
		padding: 0.15rem 0.4rem;
		transform: translate(0, -50%);
		border: 1px solid #392b23;
		border-radius: 6px;
		background: #fffdf8;
		color: #392b23;
		font-size: 0.72rem;
		font-weight: 800;
		line-height: 1.2;
		white-space: nowrap;
	}

	.callout-label.end {
		transform: translate(-100%, -50%);
	}

	@media (prefers-reduced-motion: reduce) {
		.country-shape,
		.map-marker circle {
			transition-duration: 0ms !important;
			transition-delay: 0ms !important;
		}
	}

	.country-shape.interactive,
	.map-marker.interactive {
		cursor: help;
	}

	.country-shape:focus-visible,
	.map-marker:focus-visible circle {
		stroke: #392b23;
		stroke-width: 1.8;
	}

	.country-shape:focus,
	.map-marker:focus {
		outline: none;
	}

	.marker-leader {
		stroke: #6d6256;
		stroke-opacity: 0.65;
		stroke-width: 0.7;
		pointer-events: none;
	}

	.map-marker text {
		fill: #392b23;
		font-size: 8.5px;
		font-weight: 500;
		paint-order: stroke;
		stroke: #fffdf8;
		stroke-linejoin: round;
		stroke-width: 1.5px;
		pointer-events: none;
	}

	.map-tooltip {
		position: absolute;
		z-index: 2;
		width: min(18rem, calc(100vw - 3rem));
		padding: 10px 12px;
		transform: translate(10px, 10px);
		border: 1px solid #ded7c9;
		border-radius: 9px;
		background: #fffdf8;
		box-shadow: 0 5px 18px rgb(45 35 22 / 17%);
		color: #49473f;
		font-size: 0.72rem;
		line-height: 1.4;
		pointer-events: none;
	}

	.map-tooltip.flip-x {
		transform: translate(calc(-100% - 10px), 10px);
	}

	.map-tooltip.flip-y {
		margin-top: -10px;
		transform: translate(10px, -100%);
	}

	.map-tooltip.flip-x.flip-y {
		transform: translate(calc(-100% - 10px), -100%);
	}

	.map-tooltip strong {
		display: block;
		margin-bottom: 4px;
		color: #363d35;
		font-size: 0.8rem;
	}

	.map-tooltip p {
		margin: 3px 0 0;
	}

	.map-message {
		margin: 0;
		padding: 2px 22px 10px;
		border-inline: 1px solid var(--rule);
		background: var(--paper);
		color: #8d402d;
		font-size: 0.75rem;
	}

	.map-legend {
		display: grid;
		grid-template-columns: minmax(15rem, 1fr) auto;
		align-items: end;
		gap: 18px;
		padding: 8px 22px 12px;
		border-bottom: 0;
	}

	.legend-scale {
		min-width: 0;
	}

	.legend-heading,
	.legend-ticks {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		color: #55554d;
		font-size: 0.64rem;
	}

	.legend-heading {
		margin-bottom: 3px;
		font-weight: 700;
	}

	.legend-bar {
		height: 10px;
		border: 1px solid rgb(57 43 35 / 16%);
		border-radius: 999px;
		background: linear-gradient(90deg, var(--harder), var(--unchanged), var(--easier));
	}

	.legend-ticks {
		margin-top: 3px;
	}

	.legend-ticks span:nth-child(2) {
		text-align: center;
	}

	.legend-ticks span:last-child {
		text-align: right;
	}

	.marker-legend {
		margin: 0;
		color: #55554d;
		font-size: 0.65rem;
	}

	.marker-legend span {
		color: #684332;
		font-size: 0.95rem;
	}

	.map-foot {
		padding: 8px 22px 14px;
		border-bottom: 0;
		color: var(--text-muted);
		font-size: 0.72rem;
		line-height: 1.45;
	}

	.map-foot p {
		max-width: 52rem;
		margin: 0 0 5px;
	}

	.map-foot p:last-child {
		margin-bottom: 0;
	}

	.map-table {
		padding: 0 22px 14px;
		border-bottom: 1px solid var(--rule);
		border-radius: 0 0 10px 10px;
		color: var(--text-muted);
		font-size: 0.72rem;
	}

	.map-table summary {
		padding: 4px 0 8px;
		color: #363d35;
		font-weight: 700;
		text-align: center;
		list-style-position: inside;
		cursor: pointer;
	}

	.table-scroll {
		max-height: 18rem;
		overflow: auto;
	}

	.map-table table {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}

	.map-table th,
	.map-table td {
		padding: 6px 10px;
		border-bottom: 1px solid var(--rule);
		text-align: center;
		white-space: nowrap;
	}

	.map-table thead th {
		position: sticky;
		top: 0;
		background: var(--paper);
		color: #363d35;
	}

	.map-table thead th:first-child,
	.map-table tbody th {
		color: #363d35;
		text-align: left;
	}

	@media (max-width: 580px) {
		.map-head {
			padding-inline: 14px;
		}

		.map-controls {
			width: 100%;
		}

		.map-control {
			flex: 1;
		}

		.map-control select {
			min-width: 0;
			width: 100%;
		}

		.map-legend {
			grid-template-columns: 1fr;
			gap: 8px;
			padding-inline: 14px;
		}

		.map-foot,
		.map-table {
			padding-inline: 14px;
		}
	}
</style>
