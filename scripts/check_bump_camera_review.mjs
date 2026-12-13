// PR #15 review regressions: correctness, accessibility and keyboard P2 findings.
// Chrome's fake camera and synthetic landmarks exercise production UI and gesture recognition.
import assert from 'node:assert/strict';
import { launchBrowser } from './browser_driver.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/bigmacflation-5609/';
const b = await launchBrowser(9455, { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader'] });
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

const window_ = () => b.evaluate(`(()=>{const r=document.querySelector('${root} .window-band');return r?r.dataset.from+'-'+r.dataset.to:null})()`);

const failures = [], passed = [];
async function regression(name, action) {
	try { await hands([]); await action(); passed.push(name); }
	catch (error) { failures.push(name + ': ' + error.message); }
}
async function key(key) {
	const codes = {Tab: 9, Escape: 27};
	await b.send('Input.dispatchKeyEvent', {type: 'keyDown', key, code: key, windowsVirtualKeyCode: codes[key]});
	await b.send('Input.dispatchKeyEvent', {type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key]});
	await b.wait(150);
}
async function focusCountry(country) {
	await key('Tab');
	await b.evaluate(`document.querySelector('${root} .country[data-country="${country}"]').focus({preventScroll:true})`);
	await b.wait(150);
}
async function pinDefault() {
	await choose(root + ' .from-year', 2004);
	await choose(root + ' .to-year', 2024);
}
async function startDrag() {
	await pinDefault();
	await hands([at(2006)]);
	await hands([at(2006)], [0]);
	await sweep(2006, 2012, [0]);
}
try {
	await b.send('Page.enable'); await b.send('Runtime.enable');
	await b.send('Emulation.setDeviceMetricsOverride', {width:1440,height:900,deviceScaleFactor:1,mobile:false});
	await b.send('Page.addScriptToEvaluateOnNewDocument', {source: `
	window.__hands=[];window.__workers=[];const Original=window.Worker;
	window.Worker=function(url,options){
		if(!String(url).includes('handTracking.worker'))return new Original(url,options);
		const worker={onmessage:null,onerror:null,terminated:false,
			postMessage(message){if(message.type==='init')setTimeout(()=>this.onmessage?.({data:{type:'ready'}}),0);
				else{message.bitmap.close();setTimeout(()=>{if(!this.terminated)this.onmessage?.({data:{type:'result',time:message.time,landmarks:window.__hands}})},0)}},
			terminate(){this.terminated=true}};window.__workers.push(worker);return worker;
	};
	`});
	await b.send('Page.navigate',{url});
	await ready(`document.querySelectorAll('${root} .bump-stage .country').length>30`,'loaded chart');
	await b.wait(1500);await click('.price-story .skip-link');await b.wait(800);
	await click(root + ' .open-camera');
	await ready(`!!document.querySelector('${root} video').srcObject && window.__workers.length===1`,'synthetic tracker');
	await regression('Correctness P2: a stationary second-hand pinch clears instead of borrowing the first hand’s year', async () => {
		await pinDefault();
		await hands([at(2006),at(2018)]);
		await hands([at(2006),at(2018)],[1]);
		await hands([at(2006),at(2018)]);
		assert.equal(await window_(),null);
	});
	for (const control of ['Clear', 'From', 'To']) {
		await regression('Correctness P2: ' + control + ' cancels a held pinch until the hand opens', async () => {
			await startDrag();
			if(control==='Clear') await click(root + ' .clear-window');
			else await choose(root + (control==='From'?' .from-year':' .to-year'),control==='From'?2008:2016);
			const expected=control==='Clear'?null:control==='From'?'2008-2024':'2004-2016';
			assert.equal(await window_(),expected);
			await sweep(2012,2018,[0]);await hands([at(2018)]);
			assert.equal(await window_(),expected);
		});
	}
	await regression('Correctness P2: a fresh open-hand gesture works after cancellation', async () => {
		await hands([at(2008)]);await hands([at(2008)],[0]);await sweep(2008,2016,[0]);await hands([at(2016)]);
		assert.equal(await window_(),'2008-2016');
	});
	await regression('Accessibility P2: visible ranks, accessible names and focused details follow the current year', async () => {
		await choose(root + ' .from-year',2004);await choose(root + ' .to-year',2012);
		const aria=await b.evaluate(`document.querySelector('${root} .country[data-country="Uruguay"]').getAttribute('aria-label')`);
		assert.match(aria,/rank 9 of \d+ in 2012/);
		await focusCountry('Uruguay');
		assert.match(await b.evaluate(`document.querySelector('${root} .tooltip')?.textContent`),/Rank 9 of \d+ in 2012/);
		await choose(root + ' .to-year',2014);
		await focusCountry('Uruguay');
		await check('focused details match the updated visible rank',`(()=>{
			const label=[...document.querySelectorAll('${root} .labels.ranked .label')].find(e=>e.textContent.includes('Uruguay'));
			const rank=Number(label.textContent.split('.')[0]);
			return document.querySelector('${root} .country[data-country="Uruguay"]').getAttribute('aria-label').includes('rank '+rank+' of ')
				&& document.querySelector('${root} .tooltip').textContent.includes('Rank '+rank+' of ')
				&& document.querySelector('${root} .tooltip').textContent.includes('in 2014');
		})()`);
	});
	await regression('Accessibility P2: missing current-year data is explained without inventing a rank', async () => {
		await choose(root + ' .to-year',2024);
		const aria=await b.evaluate(`document.querySelector('${root} .country[data-country="Russia"]').getAttribute('aria-label')`);
		assert.match(aria,/no data in 2024/i);
		assert.doesNotMatch(aria,/rank \d/);
		await focusCountry('Russia');
		assert.match(await b.evaluate(`document.querySelector('${root} .tooltip')?.textContent`),/No data.*2024/);
	});
	await regression('Keyboard P2: Escape from a focused country closes the view and releases all resources', async () => {
		await focusCountry('Uruguay');
		assert.ok(await b.evaluate(`!!document.querySelector('${root} .tooltip')`));
		await b.evaluate(`window.__tracks=document.querySelector('${root} video').srcObject.getTracks()`);
		await key('Escape');
		await ready(`!document.querySelector('${root} .bump-frame.camera')`,'Escape closes camera view',2);
		await check('Escape restores focus and stops camera and worker',`window.__tracks.every(t=>t.readyState==='ended')
			&& window.__workers.at(-1).terminated && document.activeElement.classList.contains('open-camera')
			&& !document.querySelector('.site-header').inert && document.documentElement.style.overflow===''`);
	});
	const exceptions=b.events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.text);
	assert.deepEqual(exceptions,[]);
	console.log(JSON.stringify({passed,failures},null,2));
	assert.equal(failures.length,0,failures.join('\n'));
} finally {await b.close();}
