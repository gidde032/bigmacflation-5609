<!--
	BumpCameraPanel.svelte: the webcam preview beside the bump chart's camera view (Viz 1). It owns
	the camera while mounted and reports each tracked frame as a gesture mode plus the hand's
	left-to-right position; the chart decides what those mean (see $lib/yearScrub).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { HandTracking, type TrackingFrame } from '$lib/handTracking';
	import { HandGestures, HandIdentity, HAND_CONNECTIONS, cameraPoint, pinchRatio, type GestureMode } from '$lib/handGestures';
	import { SCRUB_ZONE, type ScrubInput } from '$lib/yearScrub';

	type Props = {
		startYear: number;
		endYear: number;
		onGesture: (input: ScrubInput) => void;
	};

	let { startYear, endYear, onGesture }: Props = $props();

	// The middle knuckle barely moves when the fingers pinch, unlike a fingertip.
	const POINTER = 9;
	const gestureLabels: Record<GestureMode, string> = {
		idle: 'No hand detected. Show an open hand.',
		pointing: 'Move left or right. Pinch to set the start year.',
		pinching: 'Start year set. Drag to the end year.',
		panning: 'Dragging. Release on the end year.',
		zooming: 'Use one hand to set a window.',
		release: 'Open your hand to continue.'
	};

	let video: HTMLVideoElement;
	let canvas: HTMLCanvasElement;
	let cameraOn = $state(false);
	let status = $state('');
	let error = $state('');
	let mode = $state<GestureMode>('idle');
	let frames = $state(0);
	let tracking: HandTracking | undefined;
	let staleHands: ReturnType<typeof setTimeout> | undefined;
	const gestures = new HandGestures();
	const identities = new HandIdentity();

	function clearHands() {
		clearTimeout(staleHands);
		gestures.reset();
		identities.reset();
		mode = 'idle';
		canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
		onGesture({ mode: 'idle', fraction: null, time: performance.now() });
	}

	function stopCamera() {
		tracking?.stop();
		cameraOn = false;
		status = '';
		clearHands();
	}

	/** Normal controls cancel the current gesture; a held pinch must open before rearming. */
	export function cancelGesture() {
		clearHands();
	}

	function startCamera() {
		error = '';
		cameraOn = true;
		frames = 0;
		tracking ??= new HandTracking(video, base + '/handtracking', {
			onState: (state) => {
				status = {
					camera: 'Waiting for camera permission…',
					model: 'Loading hand tracking…',
					running: '',
					paused: 'Tracking paused while this tab is hidden'
				}[state];
			},
			onFrame: trackingFrame,
			onError: (message) => {
				stopCamera();
				// The shared tracker words its fallback advice for the map.
				error = message.replace(/(the )?normal map controls/, 'the From and To menus');
			}
		});
		void tracking.start();
	}

	function trackingFrame(frame: TrackingFrame) {
		if (!cameraOn || document.hidden) return;
		clearTimeout(staleHands);
		const viewport = { x: canvas.clientWidth, y: canvas.clientHeight };
		const source = { x: frame.width, y: frame.height };
		if (!source.x || !source.y || !viewport.x || !viewport.y) return;
		const hands = identities.identify(frame.landmarks.filter((landmarks) => landmarks.length === 21));
		const mapped = hands.map((hand) => ({
			...hand,
			points: hand.landmarks.map((point) => cameraPoint(point, source, viewport))
		}));
		const result = gestures.update(
			mapped.map((hand) => {
				const point = hand.points[POINTER];
				return {
					id: hand.id,
					point,
					pinchRatio: pinchRatio(hand.landmarks, source),
					visible: point.x >= 0 && point.y >= 0 && point.x <= viewport.x && point.y <= viewport.y
				};
			}),
			frame.time
		);
		mode = result.mode;
		frames++;
		onGesture({
			mode: result.mode,
			fraction: result.cursor ? result.cursor.x / viewport.x : null,
			handId: result.handId ?? null,
			time: frame.time
		});
		draw(mapped, result.cursor, viewport);
		staleHands = setTimeout(clearHands, 250);
	}

	function draw(
		hands: { points: { x: number; y: number }[] }[],
		cursor: { x: number; y: number } | null,
		viewport: { x: number; y: number }
	) {
		const ratio = window.devicePixelRatio || 1;
		canvas.width = Math.round(viewport.x * ratio);
		canvas.height = Math.round(viewport.y * ratio);
		const context = canvas.getContext('2d');
		if (!context) return;
		context.scale(ratio, ratio);
		context.lineWidth = 2;
		context.strokeStyle = '#6ee7dc';
		context.fillStyle = '#fffdf8';
		context.shadowColor = '#12342d';
		context.shadowBlur = 3;
		for (const hand of hands) {
			for (const [a, b] of HAND_CONNECTIONS) {
				context.beginPath();
				context.moveTo(hand.points[a].x, hand.points[a].y);
				context.lineTo(hand.points[b].x, hand.points[b].y);
				context.stroke();
			}
			for (const point of hand.points) {
				context.beginPath();
				context.arc(point.x, point.y, 2, 0, 2 * Math.PI);
				context.fill();
			}
		}
		if (!cursor) return;
		context.shadowBlur = 0;
		context.lineWidth = 3;
		context.fillStyle = mode === 'pinching' || mode === 'panning' ? '#bc661e' : '#12664f';
		context.strokeStyle = '#fffdf8';
		context.beginPath();
		context.arc(cursor.x, cursor.y, 8, 0, 2 * Math.PI);
		context.fill();
		context.stroke();
	}

	// Mounted only by the button that opens the camera view, so mounting is the opt-in.
	onMount(() => {
		const visibility = () => {
			clearHands();
			tracking?.pause(document.hidden);
		};
		document.addEventListener('visibilitychange', visibility);
		startCamera();
		return () => {
			document.removeEventListener('visibilitychange', visibility);
			stopCamera();
		};
	});
</script>

<div class="bump-camera">
	<div class="preview" class:off={!cameraOn}>
		<video bind:this={video} muted playsinline aria-hidden="true"></video>
		<!-- The part of the frame between these marks covers the whole year range. -->
		<span class="zone" style:left="{SCRUB_ZONE.left * 100}%" aria-hidden="true">{startYear}</span>
		<span class="zone end" style:left="{SCRUB_ZONE.right * 100}%" aria-hidden="true">{endYear}</span>
		<canvas bind:this={canvas} data-tracking-frames={frames} data-gesture={mode} aria-hidden="true"></canvas>
		{#if !cameraOn}<p class="off-note">Camera off</p>{/if}
	</div>

	<button type="button" class="camera-toggle" aria-pressed={cameraOn} onclick={() => (cameraOn ? stopCamera() : startCamera())}>
		{cameraOn ? 'Stop camera' : error ? 'Retry camera' : 'Start camera'}
	</button>

	{#if error}
		<p class="camera-message error" role="alert">{error}</p>
	{:else if cameraOn}
		<p class="camera-message" role="status">{status || gestureLabels[mode]}</p>
	{/if}
	<p class="camera-help">
		Move your hand to sweep the years. <b>Pinch, drag and release</b> to set a window; release on
		the same year to clear it. Video stays on your device and is never uploaded or recorded.
	</p>
</div>

<style>
	.bump-camera {
		display: grid;
		gap: 6px;
	}

	.preview {
		position: relative;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		border-radius: 8px;
		background: #202c25;
	}

	video,
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	video {
		object-fit: cover;
		transform: scaleX(-1);
	}

	.off video,
	.off canvas {
		visibility: hidden;
	}

	.off-note {
		position: absolute;
		inset: 45% 0 auto;
		margin: 0;
		color: #fffdf8;
		font-size: 0.75rem;
		text-align: center;
	}

	.zone {
		position: absolute;
		top: 0;
		bottom: 0;
		padding: 4px;
		border-left: 1px dashed rgb(255 253 248 / 70%);
		color: #fffdf8;
		font-size: 0.65rem;
		font-weight: 800;
		text-shadow: 0 1px 2px #000;
		writing-mode: vertical-rl;
	}

	.zone.end {
		border-left: 0;
		border-right: 1px dashed rgb(255 253 248 / 70%);
		transform: translateX(-100%);
	}

	.camera-toggle {
		min-height: 34px;
		border: 1px solid var(--control-border);
		border-radius: 7px;
		background: var(--surface);
		color: #392b23;
		font: inherit;
		font-size: 0.75rem;
		cursor: pointer;
	}

	.camera-toggle:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	.camera-message {
		margin: 0;
		color: #12664f;
		font-size: 0.75rem;
		font-weight: 800;
		line-height: 1.4;
	}

	.camera-message.error {
		color: #8c302a;
	}

	.camera-help {
		margin: 0;
		color: #3f4239;
		font-size: 0.7rem;
		line-height: 1.45;
	}
</style>
