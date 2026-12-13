import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

type Request = { type: 'init'; assets: string; delegate?: 'GPU' | 'CPU' } | { type: 'frame'; bitmap: ImageBitmap; time: number };
let tracker: HandLandmarker | undefined;

self.onmessage = async (event: MessageEvent<Request>) => {
	const request = event.data;
	if (request.type === 'init') {
		try {
			// Module loaders work in a module worker without document/importScripts.
			const files = await FilesetResolver.forVisionTasks(`${request.assets}/wasm`, true);
			let delegate: 'GPU' | 'CPU' = request.delegate ?? 'GPU';
			// The SDK consumes and clears the module's global factory. A distinct CPU
			// loader URL reevaluates that factory after a failed GPU initialization.
			const create = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions({
				...files, wasmLoaderPath: files.wasmLoaderPath + (delegate === 'CPU' ? '?delegate=cpu' : '')
			}, {
				baseOptions: { modelAssetPath: `${request.assets}/hand_landmarker.task`, delegate },
				canvas: new OffscreenCanvas(640, 480), runningMode: 'VIDEO', numHands: 2,
				minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.6
			});
			try { tracker = await create(delegate); }
			catch (error) {
				if (delegate === 'CPU') throw error;
				delegate = 'CPU'; tracker = await create('CPU');
			}
			self.postMessage({ type: 'ready', delegate });
		} catch (error) {
			self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
		}
		return;
	}
	try {
		if (!tracker) throw new Error('Hand tracker is not ready.');
		const result = tracker.detectForVideo(request.bitmap, request.time);
		self.postMessage({ type: 'result', landmarks: result.landmarks, time: request.time });
	} catch (error) {
		self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
	} finally {
		request.bitmap.close();
	}
};
