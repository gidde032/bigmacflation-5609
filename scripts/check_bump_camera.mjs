// Production browser checks for the bump chart's camera view. Fake camera devices avoid opening a
// real webcam. The first pass runs the real model; later passes inject synthetic hand landmarks.
// Set SCREENSHOT_DIR to also save screenshots.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launchBrowser } from './browser_driver.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/bigmacflation-5609/';
const b = await launchBrowser(9452, { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader'] });
const root = '#price-rankings';
const checks = [];

async function check(name, expression) {
	assert.ok(await b.evaluate(expression), name);
	checks.push(name);
}
async function ready(expression, name, seconds = 10) {
	for (let i = 0; i < seconds * 10; i++) {
		if (await b.evaluate(expression)) return;
		await b.wait(100);
	}
	throw new Error(`Timed out: ${name}. ${await b.evaluate(`document.querySelector('${root} .camera-message')?.textContent`)}`);
}
async function click(selector) {
	await b.evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(typeof element.click==='function')element.click();else element.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));})()`);
	await b.wait(150);
}
async function choose(selector, value) {
	await b.evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(selector)});s.value=${JSON.stringify(String(value))};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
	await b.wait(200);
}
async function screenshot(name) {
	const dir = process.env.SCREENSHOT_DIR;
	if (!dir) return;
	const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
	mkdirSync(dir, { recursive: true });
	writeFileSync(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
}

/** Hand position (share of the preview) in the middle of a year's slot. */
const at = (year) => 0.15 + ((year - 2004) / 20) * 0.7;

/** Put synthetic hands on the preview; `closed` lists the pinching ones. */
async function hands(fractions, closed = []) {
	await b.evaluate(`(() => {
		const video=document.querySelector('${root} video'), box=document.querySelector('${root} .bump-camera canvas');
		const width=box.clientWidth, height=box.clientHeight;
		const scale=Math.max(width/video.videoWidth,height/video.videoHeight);
		const dx=(width-video.videoWidth*scale)/2;
		window.__hands=${JSON.stringify(fractions)}.map((fraction,index)=>{
			const x=1-(fraction*width-dx)/(video.videoWidth*scale), y=.5;
			const hand=Array.from({length:21},()=>({x,y,z:0}));
			hand[0]={x,y:y+.15,z:0};hand[8]={x,y:y-.1,z:0};
			hand[4]={x:x+(${JSON.stringify(closed)}.includes(index)?.005:.12),y:y-.1,z:0};
			return hand;
		});
	})()`);
	await b.wait(400);
}
/** Move one hand in small steps, as a real hand does, so it keeps its identity. */
async function sweep(from, to, closed = []) {
	const steps = Math.max(1, Math.ceil(Math.abs(at(to) - at(from)) / 0.12));
	for (let i = 1; i <= steps; i++) await hands([at(from) + ((at(to) - at(from)) * i) / steps], closed);
}

const cursorYear = () => b.evaluate(`document.querySelector('${root} .cursor')?.dataset.year ?? null`);
const window_ = () => b.evaluate(`(()=>{const r=document.querySelector('${root} .window-band');return r?r.dataset.from+'-'+r.dataset.to:null})()`);
const movers = () => b.evaluate(`[...document.querySelectorAll('${root} [data-mover]')].map(e=>e.dataset.mover+' '+e.dataset.change)`);
const pressed = () => b.evaluate(`[...document.querySelectorAll('${root} .bump-stage .country[aria-pressed="true"]')].map(e=>e.dataset.country).sort().join()`);
const defaultMovers = ['Uruguay 36', 'Argentina 20', 'Taiwan -18', 'South Korea -17'];

try {
	await b.send('Page.enable'); await b.send('Runtime.enable'); await b.send('Network.enable');
	await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__cameraRequests=0;if(navigator.mediaDevices){const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(...args)=>{window.__cameraRequests++;return original(...args)};}` });
	await b.send('Page.navigate', { url });
	await ready(`document.querySelectorAll('${root} .bump-stage .country').length>30`, 'loaded chart');
	await b.wait(1500);
	await check('no camera request or tracking asset before the button', `window.__cameraRequests===0`);
	assert.ok(!b.events.some((event) => event.method === 'Network.requestWillBeSent' && /handtracking|handTracking\.worker/.test(event.params.request.url)));
	await check('the combined Explore chart has no camera button', `!document.querySelector('#explore .open-camera')`);
	await click('.price-story .skip-link');
	await b.wait(800);
	const highlights = await pressed();

	await click(`${root} .open-camera`);
	await ready(`Number(document.querySelector('${root} .bump-camera canvas')?.dataset.trackingFrames)>2`, 'real MediaPipe inference', 45);
	await check('one button opens a modal view and runs the real model', `window.__cameraRequests===1 && document.querySelector('${root} .bump-frame').matches(':popover-open') && !!document.querySelector('${root} video').srcObject && document.querySelector('.site-header').inert`);
	await b.evaluate(`window.__tracks=document.querySelector('${root} video').srcObject.getTracks()`);
	await click(`${root} .camera-toggle`);
	await check('Stop camera releases the tracks but keeps the view', `window.__tracks.every(t=>t.readyState==='ended') && document.querySelector('${root} video').srcObject===null && !!document.querySelector('${root} .bump-frame.camera')`);

	// Replace only the tracking worker; the panel, gesture engine and chart are the production code.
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
	await ready(`!!document.querySelector('${root} video').srcObject && window.__workers.length===1`, 'synthetic tracking');

	await hands([at(2006)]);
	assert.equal(await cursorYear(), '2006'); checks.push('the hand position moves the year cursor');
	await check('labels show ranks for the cursor year', `document.querySelector('${root} .labels.ranked').dataset.year==='2006'`);
	await hands([at(2006)], [0]);
	await sweep(2006, 2012, [0]);
	await check('dragging shades the band and waits for release', `!document.querySelector('${root} [data-mover]')`);
	assert.equal(await window_(), '2006-2012');
	await sweep(2012, 2018, [0]);
	await hands([at(2018)]);
	assert.equal(await window_(), '2006-2018');
	assert.equal((await movers()).length, 4); checks.push('pinch, drag and release pins a window with four movers');
	await check('exactly four lines are coloured while pinned', `document.querySelectorAll('${root} .bump-stage .country.on').length===4`);
	await screenshot('bump-camera-pinned');
	await click(`${root} .bump-stage .country[data-country="China"]`);
	assert.equal(await pressed(), highlights); checks.push('highlights cannot change while a window is pinned');

	await sweep(2018, 2010);
	assert.equal(await cursorYear(), '2010');
	assert.equal(await window_(), '2006-2018'); checks.push('moving after release leaves the window pinned');

	await hands([at(2010)], [0]);
	await sweep(2010, 2014, [0]);
	await hands([]);
	assert.equal(await window_(), '2006-2018');
	assert.equal(await cursorYear(), null); checks.push('losing the hand drops the drag and keeps the window');

	await hands([at(2008), at(2016)]);
	await hands([at(2008), at(2016)], [0, 1]);
	await hands([]);
	assert.equal(await window_(), '2006-2018'); checks.push('a two-hand pinch sets no window');

	await hands([at(2010)]);
	await hands([at(2010)], [0]);
	await hands([at(2010)]);
	assert.equal(await window_(), null);
	assert.equal(await pressed(), highlights);
	await check('releasing on the same year clears and restores the highlights', `document.querySelectorAll('${root} .bump-stage .country.on').length===${highlights.split(',').length}`);

	await hands([]);
	await choose(`${root} .from-year`, 2004);
	assert.deepEqual(await movers(), defaultMovers); checks.push('the default window lists the expected four places');
	await check('the view fits a 1440 × 900 screen', `(()=>{const f=document.querySelector('${root} .bump-frame');return f.scrollHeight<=f.clientHeight+1})()`);
	await screenshot('bump-camera-default');
	await choose(`${root} .to-year`, 2004);
	assert.equal(await window_(), null); checks.push('From and To on the same year clear the window');
	await choose(`${root} .to-year`, 2012);
	await click(`${root} .clear-window`);
	assert.equal(await window_(), null); checks.push('Clear removes the window');

	await choose(`${root} .from-year`, 2004);
	await choose(`${root} .bump-control select`, 'Europe');
	assert.ok((await movers()).length > 0); checks.push('movers follow the Region filter');
	await choose(`${root} .bump-control select`, 'All');

	await b.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
	await b.wait(500);
	await check('the view fits a 1366 × 768 screen', `(()=>{const f=document.querySelector('${root} .bump-frame'),s=f.querySelector('.bump-stage svg').getBoundingClientRect();return f.scrollHeight<=f.clientHeight+1&&s.bottom<=innerHeight})()`);

	await b.evaluate(`window.__tracks=document.querySelector('${root} video').srcObject.getTracks()`);
	await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
	await b.wait(400);
	await check('Esc closes the view, stops the camera and restores focus', `!document.querySelector('${root} .bump-frame.camera') && window.__tracks.every(t=>t.readyState==='ended') && window.__workers.at(-1).terminated && document.activeElement.classList.contains('open-camera') && !document.querySelector('.site-header').inert && document.documentElement.style.overflow===''`);
	assert.equal(await pressed(), highlights); checks.push('highlights survive the camera view');

	for (const [width, height] of [[390, 844], [844, 390]]) {
		await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
		await b.wait(400);
		await check(`no camera button on a ${width} × ${height} phone screen`, `getComputedStyle(document.querySelector('${root} .open-camera')).display==='none'`);
	}
	await b.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
	await b.wait(400);

	await b.evaluate(`navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('denied','NotAllowedError'))`);
	await click(`${root} .open-camera`);
	await ready(`!!document.querySelector('${root} .camera-message.error')`, 'denied permission');
	await check('permission denial is explained', `document.querySelector('${root} .camera-message.error').textContent.includes('denied') && document.querySelector('${root} .camera-toggle').textContent.trim()==='Retry camera'`);
	await choose(`${root} .from-year`, 2004);
	assert.deepEqual(await movers(), defaultMovers); checks.push('From and To work without a camera');
	await click(`${root} .close-camera`);

	const exceptions = b.events
		.filter((event) => event.method === 'Runtime.exceptionThrown')
		.map(({ params }) => params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
	assert.deepEqual(exceptions, [], 'no uncaught browser exceptions');
	console.log(JSON.stringify({ checks: checks.length, passed: checks }, null, 2));
} finally {
	await b.close();
}
