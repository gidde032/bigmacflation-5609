// Production browser checks. Fake camera devices avoid opening a real webcam.
// The first pass runs the real model; subsequent passes inject synthetic landmarks.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launchBrowser } from './browser_driver.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/bigmacflation-5609/';
const b = await launchBrowser(9451, { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader'] });
const root = '#affordability-map';
const checks = [];
async function check(name, expression) { assert.ok(await b.evaluate(expression), name); checks.push(name); }
async function ready(expression, name, seconds = 10) {
	for (let i = 0; i < seconds * 10; i++) { if (await b.evaluate(expression)) return; await b.wait(100); }
	throw new Error(`Timed out: ${name}. ${await b.evaluate(`document.querySelector('${root} .camera-message')?.textContent`)}`);
}
async function click(selector) {
	await b.evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(typeof element.click==='function')element.click();else element.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));})()`);
	await b.wait(100);
}
const view = () => b.evaluate(`document.querySelector('${root} .map-content').getAttribute('transform')`);
async function screenshot(name) {
	const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
	mkdirSync('docs/screenshots', { recursive: true });
	writeFileSync(`docs/screenshots/${name}.png`, Buffer.from(data, 'base64'));
}
async function keyboard(key, shift = false) {
	const codes = { Enter: 13, Escape: 27, Tab: 9 };
	await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: codes[key], modifiers: shift ? 8 : 0 });
	await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key], modifiers: shift ? 8 : 0 });
	await b.wait(50);
}
async function landmarks(points, closed = []) {
	await b.evaluate(`(() => {
		const video=document.querySelector('${root} video'), box=document.querySelector('${root} .hand-canvas').getBoundingClientRect();
		const scale=Math.max(box.width/video.videoWidth,box.height/video.videoHeight);
		const dx=(box.width-video.videoWidth*scale)/2,dy=(box.height-video.videoHeight*scale)/2;
		window.__hands=${JSON.stringify(points)}.map((point,index)=>{
			const x=1-(point.x-dx)/(video.videoWidth*scale),y=(point.y-dy)/(video.videoHeight*scale);
			const hand=Array.from({length:21},()=>({x,y:y+.025,z:0}));
			hand[0]={x,y:y+.1,z:0};hand[9]={x,y:y+.025,z:0};hand[8]={x,y,z:0};
			hand[4]={x:x+(${JSON.stringify(closed)}.includes(index)? .005:.09),y,z:0};return hand;
		});
	})()`);
}
async function interior(country, margin = 0) {
	return b.evaluate(`(() => {
		const shape=document.querySelector('${root} .country-shape[data-country="${country}"]'), rect=shape.getBoundingClientRect();
		const box=document.querySelector('${root} .hand-canvas').getBoundingClientRect();
		for(let y=rect.top+2;y<rect.bottom;y+=3)for(let x=rect.left+2;x<rect.right;x+=3){
			if([[0,0],[-${margin},0],[${margin},0],[0,-${margin}],[0,${margin}],[-${margin},-${margin}],[${margin},${margin}]].every(([dx,dy])=>document.elementFromPoint(x+dx,y+dy)===shape))return{x:x-box.left,y:y-box.top};
		}throw Error('No visible interior of ${country}');
	})()`);
}

try {
	await b.send('Page.enable'); await b.send('Runtime.enable'); await b.send('Network.enable');
	await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__cameraRequests=0;const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(...args)=>{window.__cameraRequests++;return original(...args)};` });
	await b.send('Page.navigate', { url });
	await ready(`document.querySelectorAll('${root} .country-shape.interactive').length>20`, 'loaded map');
	await check('guided story does not offer camera controls or request permission', `!document.querySelector('${root} .camera-toggle') && window.__cameraRequests===0`);
	assert.ok(!b.events.some((event) => event.method === 'Network.requestWillBeSent' && /handtracking|handTracking\.worker/.test(event.params.request.url)), 'tracking assets must not load before activation');
	checks.push('tracking assets are lazy');
	await b.wait(1500); // Earlier charts and fonts can change the height above this story.
	await click('.affordability-story .skip-link');
	await ready(`!!document.querySelector('${root} .camera-toggle')`, 'unlocked camera controls');
	await b.wait(1000);
	const before = await view();
	await click(`${root} .country-shape[data-country="China"]`);
	await check('standalone mouse selection pins details and does not zoom', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true' && document.querySelector('${root} .map-tooltip.pinned strong').textContent==='China'`);
	assert.equal(await view(), before);
	await click(`${root} .country-shape[data-country="China"]`);
	await check('same country clears selection', `!document.querySelector('${root} [aria-pressed="true"]') && !document.querySelector('${root} .map-tooltip.pinned')`);
	await b.evaluate(`document.querySelector('${root} .country-shape[data-country="China"]').focus({preventScroll:true})`);
	await keyboard('Enter');
	await check('keyboard selection matches mouse', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true'`);
	await keyboard('Escape');
	await check('Escape dismisses details while keeping selection', `!document.querySelector('${root} .map-tooltip.pinned') && document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true'`);
	await click(`${root} .country-shape[data-country="China"]`);

	await click(`${root} .camera-toggle`);
	await ready(`Number(document.querySelector('${root} .hand-canvas').dataset.trackingFrames)>2`, 'real MediaPipe worker inference', 45);
	await check('real worker executes the locally hosted model on a fake camera', `window.__cameraRequests===1 && !!document.querySelector('${root} video').srcObject && document.querySelector('${root} .camera-toggle').getAttribute('aria-pressed')==='true'`);
	// DevTools' page Network domain does not report subworker fetches. Verify the
	// responses directly; the frame count above proves the worker actually ran them.
	const assets = await b.evaluate(`Promise.all(['hand_landmarker.task','wasm/vision_wasm_module_internal.js','wasm/vision_wasm_module_internal.wasm'].map(async path=>{const response=await fetch(${JSON.stringify(url)}+'handtracking/'+path);return{url:response.url,status:response.status,mimeType:response.headers.get('content-type')}}))`);
	assert.ok(assets.some((asset) => asset.url.endsWith('.wasm') && asset.status === 200 && asset.mimeType === 'application/wasm'));
	assert.ok(assets.some((asset) => asset.url.endsWith('.task') && asset.status === 200));
	assert.ok(assets.every((asset) => asset.status === 200 && asset.url.startsWith(url)));
	checks.push('model/WASM/worker load under the production Pages base path with correct MIME');
	const workerUrl = b.events.find((event) => event.method === 'Network.requestWillBeSent' && event.params.request.url.includes('handTracking.worker'))?.params.request.url;
	assert.ok(workerUrl, 'the production worker URL is observable');
	await b.evaluate(`new Promise((resolve,reject)=>{
		const worker=new Worker(${JSON.stringify(workerUrl)},{type:'module'});
		const timer=setTimeout(()=>{worker.terminate();reject(Error('CPU worker timed out'))},20000);
		const finish=(error)=>{clearTimeout(timer);worker.terminate();error?reject(error):resolve(true)};
		worker.onerror=()=>finish(Error('CPU worker failed'));
		worker.onmessage=async(event)=>{
			if(event.data.type==='error')finish(Error(event.data.message));
			else if(event.data.type==='ready'){
				const bitmap=await createImageBitmap(document.querySelector('${root} video'));
				worker.postMessage({type:'frame',bitmap,time:performance.now()},[bitmap]);
			}else if(event.data.type==='result')finish();
		};
		worker.postMessage({type:'init',assets:${JSON.stringify(url + 'handtracking')},delegate:'CPU'});
	})`);
	checks.push('CPU delegate executes real inference using the separate module loader');
	await b.evaluate(`window.__tracks=document.querySelector('${root} video').srcObject.getTracks()`);
	await click(`${root} .camera-toggle`);
	await check('stop releases camera tracks and video', `window.__tracks.every(track=>track.readyState==='ended') && document.querySelector('${root} video').srcObject===null`);

	// Replace only this feature's worker; exercise the production UI/controller/gesture engine.
	await b.evaluate(`(() => {
		window.__hands=[];window.__workers=[];const Original=window.Worker;
		window.Worker=function(url,options){
			if(!String(url).includes('handTracking.worker'))return new Original(url,options);
			const worker={onmessage:null,onerror:null,terminated:false,
				postMessage(message){if(message.type==='init')setTimeout(()=>this.onmessage?.({data:{type:'ready'}}),0);
				else{message.bitmap.close();setTimeout(()=>{if(!this.terminated)this.onmessage?.({data:{type:'result',time:message.time,landmarks:window.__hands}})},0)}},
				terminate(){this.terminated=true}};window.__workers.push(worker);return worker;
		};
	})()`);
	await click(`${root} .camera-toggle`);
	await ready(`!!document.querySelector('${root} video').srcObject && window.__workers.length===1`, 'synthetic tracking start');
	const point = await interior('China', 18);
	await landmarks([point]); await b.wait(250);
	await check('pointing targets the country under the mirrored cursor', `document.querySelector('${root} .country-shape[data-country="China"]').classList.contains('linked-hover')`);
	await screenshot('camera-map-dwell');
	const handView = await view();
	await b.wait(550);
	await check('dwell shows progress without selecting before 1.2 seconds', `Number(document.querySelector('${root} .hand-canvas').dataset.dwellProgress)>0 && Number(document.querySelector('${root} .hand-canvas').dataset.dwellProgress)<1 && document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='false'`);
	await landmarks([point], [0]); await b.wait(150);
	await check('pinch immediately cancels pending dwell', `Number(document.querySelector('${root} .hand-canvas').dataset.dwellProgress)===0 && document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='false'`);
	await landmarks([point]); await b.wait(500);
	await check('pinch release requires a fresh dwell instead of selecting', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='false'`);
	for (let i=0;i<10;i++) { await landmarks([{x:point.x+(i%2?14:-14),y:point.y+(i%2?8:-8)}]); await b.wait(100); }
	await check('dwell selects despite tremor within the same country', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true' && document.querySelector('${root} .map-tooltip.pinned strong').textContent==='China'`);
	assert.equal(await view(), handView);
	await b.wait(1400);
	await check('continued pointing does not toggle the selected country repeatedly', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true' && Number(document.querySelector('${root} .hand-canvas').dataset.dwellProgress)===0`);
	const ocean = { x:3, y:(await b.evaluate(`document.querySelector('${root} .hand-canvas').getBoundingClientRect().height`))*.8 };
	await landmarks([ocean]); await b.wait(150); await landmarks([point]); await b.wait(1400);
	await check('leaving the country and dwelling again deselects it', `!document.querySelector('${root} .country-shape[aria-pressed="true"]')`);
	await screenshot('camera-map-inline');

	await click(`${root} .enlarge-map`);
	await check('enlargement uses the same map without resetting the camera', `document.querySelector('${root} .affordability-frame').matches(':popover-open') && document.querySelector('${root} .affordability-frame').getAttribute('role')==='dialog'`);
	await check('enlargement makes background controls inert', `document.querySelector('.site-header').inert && document.querySelector('.affordability-story .story').inert`);
	await b.evaluate(`document.querySelector('#affordability-start').focus()`); await keyboard('Tab', true);
	await check('enlarged keyboard focus wraps through all map controls including the table', `document.activeElement.matches('.map-table summary')`);
	await b.evaluate(`document.querySelector('${root} .affordability-frame').scrollTo({top:0,behavior:'instant'});document.querySelector('${root} .enlarge-map').focus({preventScroll:true})`);
	assert.equal(await view(), handView);
	const enlargedPoint = await interior('China', 18);
	await landmarks([]); await b.wait(150); await landmarks([enlargedPoint]); await b.wait(1400);
	await check('targeting remains correct after enlargement', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true'`);
	await screenshot('camera-map-enlarged');
	await keyboard('Escape');
	await check('Escape leaves enlargement and restores focus', `!document.querySelector('${root} .affordability-frame').matches(':popover-open') && document.activeElement.classList.contains('enlarge-map')`);
	await check('leaving enlargement restores background accessibility', `!document.querySelector('.site-header').inert && !document.querySelector('.affordability-story .story').inert`);
	assert.equal(await view(), handView);

	// Two-hand zoom first, then a pinch drag at zoom > 1 (world pan is constrained).
	await b.evaluate(`document.querySelector('${root} .close-tooltip')?.click()`);
	const box = await b.evaluate(`(()=>{const r=document.querySelector('${root} .hand-canvas').getBoundingClientRect();return{width:r.width,height:r.height}})()`);
	const a={x:box.width*.35,y:box.height*.5},c={x:box.width*.65,y:box.height*.5};
	await landmarks([a,c]); await b.wait(250); await landmarks([a,c],[0,1]); await b.wait(150);
	await landmarks([{...a,x:a.x-40},{...c,x:c.x+40}],[0,1]); await b.wait(150);
	assert.notEqual(await view(), handView, 'two-hand spread zooms the map'); checks.push('two-hand spread zooms');
	await landmarks([]); await b.wait(150);
	const zoomed = await view();
	await landmarks([a]); await b.wait(250); await landmarks([a],[0]); await b.wait(120);
	await landmarks([{...a,x:a.x+50}],[0]); await b.wait(150); await landmarks([{...a,x:a.x+50}]); await b.wait(120);
	assert.notEqual(await view(), zoomed, 'pinch drag pans'); checks.push('pinch drag pans');
	await check('navigation gestures preserve selection', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true'`);
	const navigated = await view();
	await b.evaluate(`const year=document.querySelector('#affordability-start');year.value='2010';year.dispatchEvent(new Event('change',{bubbles:true}));`); await b.wait(150);
	await check('year changes preserve selection and the manually navigated camera', `document.querySelector('${root} .country-shape[data-country="China"]').getAttribute('aria-pressed')==='true'`);
	assert.equal(await view(), navigated);
	await b.evaluate(`window.__tracks=document.querySelector('${root} video').srcObject.getTracks();const story=document.querySelector('.affordability-story .story').getBoundingClientRect();window.scrollTo({top:scrollY+story.top+story.height*.75-innerHeight/2,behavior:'instant'});`);
	await ready(`!document.querySelector('${root} .camera-toggle')`, 'return to guided story');
	await check('returning to the guided story shuts down camera and pending gestures', `document.querySelector('${root} video').srcObject===null && window.__tracks.every(track=>track.readyState==='ended') && window.__workers.at(-1).terminated`);
	await click('.affordability-story .skip-link'); await b.wait(300);
	await check('returning to exploration requires explicit camera restart', `document.querySelector('${root} .camera-toggle').getAttribute('aria-pressed')==='false' && document.querySelector('${root} video').srcObject===null`);
	await click(`${root} .camera-toggle`); await b.wait(150);
	await b.evaluate(`window.__tracks=document.querySelector('${root} video').srcObject.getTracks(); document.querySelector('#explore').scrollIntoView({block:'start',behavior:'instant'})`);
	await ready(`document.querySelector('${root} video').srcObject===null`, 'offscreen camera shutdown');
	await check('leaving the map stops the stream and worker', `window.__tracks.every(track=>track.readyState==='ended') && window.__workers.at(-1).terminated`);
	await check('combined exploration has no camera controls', `!document.querySelector('#explore .camera-toggle')`);

	await click('.affordability-story .skip-link'); await b.wait(300);
	await b.evaluate(`navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('denied','NotAllowedError'))`);
	await click(`${root} .camera-toggle`);
	await ready(`!!document.querySelector('${root} .camera-message.error')`, 'denied permission state');
	await check('permission denial leaves normal map controls usable', `document.querySelector('${root} .camera-message.error').textContent.includes('denied') && document.querySelector('${root} video').srcObject===null && !document.querySelector('${root} .camera-active')`);
	await click(`${root} .country-shape[data-country="Japan"]`);
	await check('selection still works after a camera failure', `document.querySelector('${root} .country-shape[data-country="Japan"]').getAttribute('aria-pressed')==='true'`);
	assert.equal(b.events.filter((event) => event.method === 'Runtime.exceptionThrown').length, 0, 'no uncaught browser exceptions');
	console.log(JSON.stringify({ checks: checks.length, passed: checks }, null, 2));
} catch (error) {
	console.error(await b.evaluate(`JSON.stringify({scroll:scrollY,progress:(innerHeight/2-document.querySelector('.affordability-story .story').getBoundingClientRect().top)/document.querySelector('.affordability-story .story').getBoundingClientRect().height*100,controls:!!document.querySelector('${root} .camera-toggle'),frame:document.querySelector('${root} .affordability-frame').className,role:document.querySelector('${root} [data-country="China"]').getAttribute('role'),selected:document.querySelector('${root} [data-country="China"]').getAttribute('aria-pressed'),tip:document.querySelector('${root} .map-tooltip')?.textContent,status:document.querySelector('${root} .camera-message')?.textContent})`));
	throw error;
} finally { await b.close(); }
