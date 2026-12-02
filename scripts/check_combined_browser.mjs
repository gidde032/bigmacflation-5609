// Run after npm test, with a freshly restarted npm run preview server.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { csvParse, autoType } from 'd3';
import { launchBrowser } from './browser_driver.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/bigmacflation-5609/';
const browser = await launchBrowser();
const { send, evaluate, wait } = browser;
const root = '#explore';
const tests = [];
const check = (name, value) => { assert.ok(value, name); tests.push(name); };
async function ready(expression, label) {
	for (let i = 0; i < 60; i++) { if (await evaluate(expression)) return; await wait(100); }
	throw new Error(`Timed out: ${label}`);
}
async function select(id, value) {
	await evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.value = ${JSON.stringify(String(value))}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
	await wait(100);
}
async function button(text) {
	await evaluate(`Array.from(document.querySelectorAll('${root} button')).find(el => el.textContent.trim() === ${JSON.stringify(text)}).click()`);
	await wait(100);
}
const transform = () => evaluate(`document.querySelector('${root} .map-content').getAttribute('transform')`);
const active = () => evaluate(`document.querySelector('${root} .selection-summary').dataset.selectedCountry`);
const selectedNames = () => evaluate(`(() => {const country=document.querySelector('${root} .selection-summary').dataset.selectedCountry;return country?[country]:[];})()`);
async function chooseCountry(country) {
	await evaluate(`document.querySelector('${root} .country-row[data-country=${JSON.stringify(country)}]').click()`);
	await wait(100);
}
async function keyboard(selector, key = 'Enter') {
	await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus({preventScroll:true})`);
	const code = key === ' ' ? 'Space' : key;
	const windowsVirtualKeyCode = key === 'Enter' ? 13 : key === 'Escape' ? 27 : 32;
	await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, text: key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined });
	await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
	await wait(100);
}
async function screenshot(name) {
	const { data } = await send('Page.captureScreenshot', { format: 'png' });
	mkdirSync('docs/screenshots', { recursive: true });
	writeFileSync(`docs/screenshots/${name}.png`, Buffer.from(data, 'base64'));
}


async function assertDesktopFit(label, withSelection=true) {
	check(`${label}: complete charts, controls and descriptions fit beneath navigation`,await evaluate(`(() => {
		const header=document.querySelector('.site-header').getBoundingClientRect();
		const selectors=['#explore-heading','${root} .shared-controls','${root} .linked-charts > *','${root} .bump-foot','${root} .map-foot','${root} .description'];
		const els=selectors.flatMap(s=>[...document.querySelectorAll(s)]);
		return els.length>=8 && els.every(el=>{const r=el.getBoundingClientRect();return r.width>0 && r.height>0 && r.top>=header.bottom-1 && r.bottom<=innerHeight+1;});
	})()`));
	check(`${label}: full bump chart and axes fit without internal scrolling`,await evaluate(`(() => {
		const c=document.querySelector('${root} .bump-scroll'),stage=document.querySelector('${root} .bump-stage').getBoundingClientRect();
		const svg=document.querySelector('${root} .bump-stage svg'),r=svg.getBoundingClientRect();
		const labels=[...svg.querySelectorAll('.label')].filter(el=>el.getAttribute('text-anchor')==='end').map(el=>Number(el.textContent));
		const marks=[...svg.querySelectorAll('.line,.year-label,.label')];
		return labels.includes(1) && labels.includes(38) && c.scrollHeight<=c.clientHeight+1 && c.scrollWidth<=c.clientWidth+1 && r.top>=stage.top-1 && r.bottom<=stage.bottom+1
			&& marks.every(el=>{const b=el.getBoundingClientRect();return b.top>=stage.top-2 && b.bottom<=stage.bottom+2 && b.left>=stage.left-2 && b.right<=stage.right+2;});
	})()`));
	if(!withSelection) {
		check(`${label}: empty country prompt is visible`,await evaluate(`(() => {const e=document.querySelector('${root} .selection-prompt');if(!e || document.querySelector('${root} .line-chart'))return false;const r=e.getBoundingClientRect();return r.top>=document.querySelector('.site-header').getBoundingClientRect().bottom && r.bottom<=innerHeight+1;})()`));
		return;
	}
	check(`${label}: inflation trend is completely visible`,await evaluate(`(() => {const r=document.querySelector('${root} .line-chart').getBoundingClientRect();return r.top>=document.querySelector('.site-header').getBoundingClientRect().bottom && r.bottom<=innerHeight+1 && r.height>=120 && r.width>=250;})()`));
	check(`${label}: selected bar visible inside cropped list`,await evaluate(`(() => {const c=document.querySelector('${root} .country-chart').getBoundingClientRect(),r=document.querySelector('${root} .country-row[aria-pressed="true"]').getBoundingClientRect();return r.top>=c.top-1 && r.bottom<=c.bottom+1;})()`));
	check(`${label}: all country bars remain available`,await evaluate(`document.querySelectorAll('${root} .country-row').length===34 && document.querySelector('${root} .country-chart').scrollHeight>document.querySelector('${root} .country-chart').clientHeight`));
}

try {
	await send('Page.enable'); await send('Runtime.enable');
	await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
	await send('Page.navigate', { url: url + '#explore' });
	await ready(`document.querySelectorAll('${root} .country-row').length === 34`, '34 loaded comparison countries');
	check('shared year bounds/defaults and invalid endpoint options', await evaluate(`document.querySelector('#explore-start').value === '2004' && document.querySelector('#explore-end').value === '2024' && document.querySelectorAll('#explore-start option').length === 21 && document.querySelector('#explore-start option[value="2024"]').disabled && document.querySelector('#explore-end option[value="2004"]').disabled`));
	check('exactly three charts, no duplicated local controls or tables', await evaluate(`document.querySelectorAll('${root} .linked-charts > *').length === 3 && document.querySelectorAll('${root} .linked-charts select, ${root} .linked-charts table').length === 0`));
	check('same default price and inflation populations', await evaluate(`document.querySelectorAll('${root} .bump-stage .country').length === 34 && document.querySelectorAll('${root} .country-row').length === 34`));
	check('no automatic inflation focus', (await active()) === '');
	check('top UI has only years, region and Reset all',await evaluate(`(() => {const c=document.querySelector('${root} .shared-controls');return [...c.querySelectorAll('select')].map(el=>el.id).join(',')==='explore-start,explore-end,explore-region' && c.querySelectorAll('input').length===0 && [...c.querySelectorAll('button')].map(el=>el.textContent.trim()).join(',')==='Reset all' && !document.querySelector('#explore-search,#explore-country,#explore-active,${root} .selection-chips');})()`));
	check('unique IDs across standalone and finale instances', await evaluate(`(() => {const ids=[...document.querySelectorAll('[id]')].map(el=>el.id); return new Set(ids).size===ids.length;})()`));

	await evaluate(`document.querySelector('${root}').scrollIntoView({block:'start',behavior:'instant'})`);await wait(550);
	await assertDesktopFit('1366×768 empty',false);
	await screenshot('combined-controls');
	await screenshot('combined-empty');
	await chooseCountry('Japan'); await wait(550);
	for (const selector of ['.bump-stage .country', '.country-row', '.country-shape']) {
		check(`Japan selected in ${selector}`, await evaluate(`document.querySelector('${root} ${selector}[data-country="Japan"]').getAttribute('aria-pressed') === 'true'`));
	}
	check('focused inflation detail, pinned map tooltip and camera follow selection', await evaluate(`document.querySelector('${root} .details h3').textContent.startsWith('Japan:')`) && (await transform()) !== 'translate(0,0) scale(1)' && await evaluate(`document.querySelector('${root} .map-tooltip.pinned strong').textContent==='Japan'`));
	await chooseCountry('China');
	check('selecting China replaces Japan everywhere', (await selectedNames()).join(',') === 'China' && await evaluate(`!document.querySelector('${root} .bump-stage .country[data-country=\"Japan\"]').classList.contains('on') && document.querySelectorAll('${root} .country-row[aria-pressed=\"true\"]').length===1 && document.querySelector('${root} .map-tooltip.pinned strong').textContent==='China'`));
	await chooseCountry('Japan');await wait(550);
	check('selecting Japan replaces China', (await active()) === 'Japan' && (await selectedNames()).length === 1);
	const beforeHover=await transform();
	await evaluate(`document.querySelector('${root} .country-row[data-country="China"]').dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }))`); await wait(50);
	check('cross-chart hover does not change active selection', await evaluate(`document.querySelector('${root} .country-shape[data-country="China"]').classList.contains('linked-hover') && document.querySelector('${root} .bump-stage .country[data-country="China"]').classList.contains('hovered') && document.querySelector('${root} .details h3').textContent.includes('Japan')`) && (await active()) === 'Japan' && (await transform()) === beforeHover);
	await evaluate(`document.querySelector('${root} .country-row[data-country="China"]').dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }))`);

	await select('explore-region', 'Americas'); await wait(550);
	check('region updates both charts and clears out-of-region picks with a notice', (await selectedNames()).length === 0 && await evaluate(`document.querySelector('${root} .selection-notice').textContent.includes('Japan') && [...document.querySelectorAll('${root} .country-row')].every(el=>!['Japan','China'].includes(el.dataset.country))`));
	const regionCamera = await transform();
	await select('explore-start', 2010); await wait(200);
	check('year-only changes preserve the map camera', (await transform()) === regionCamera);
	await keyboard(`${root} .country-shape[data-country="China"]`); await wait(550);
	check('map activation outside region switches filter and selects everywhere', await evaluate(`document.querySelector('#explore-region').value === 'Asia-Pacific' && document.querySelector('${root} .country-row[data-country="China"]').getAttribute('aria-pressed')==='true'`));
	check('map tooltip stays pinned after camera motion', await evaluate(`document.querySelector('${root} .map-tooltip.pinned strong').textContent === 'China'`));
	const pinnedCamera = await transform();
	await select('explore-start', 2011);
	const chinaPrice = csvParse(readFileSync('bigmac_clean.csv', 'utf8'), autoType).find((row) => row.name === 'China' && row.date === 2011).local_price.toFixed(2);
	check('pinned tooltip values follow changed years without moving the camera', (await transform()) === pinnedCamera && await evaluate(`document.querySelector('${root} .map-tooltip.pinned').textContent.includes(${JSON.stringify(`2011 → 2024: ${chinaPrice}`)})`));
	await keyboard(`${root} .close-tooltip`, 'Escape');
	check('Escape closes only pinned map details', await evaluate(`!document.querySelector('${root} .map-tooltip.pinned') && !!document.querySelector('${root} .line-chart')`) && (await active()) === 'China');
	await chooseCountry('China');await wait(550);
	check('repeat activation clears selection, trend and details', (await active()) === '' && await evaluate(`!document.querySelector('${root} .map-tooltip.pinned,${root} .line-chart,${root} .country-row[aria-pressed=\"true\"],${root} .bump-stage .country[aria-pressed=\"true\"]')`));

	await button('Reset all'); await wait(550);
	await chooseCountry('Japan');await wait(550);
	await keyboard(`${root} .country-shape[data-country="Argentina"]`); await wait(100);
	check('excluded country retains map values without replacing selection', (await active()) === 'Japan' && await evaluate(`document.querySelector('${root} .map-tooltip').textContent.includes('Not comparable') && document.querySelector('${root} .map-tooltip').textContent.includes('Big Macs per day:')`));
	await button('Reset all');
	await keyboard(`${root} .country-shape[data-country="France"]`);
	check('Euro member activation is informational', (await selectedNames()).length === 0 && await evaluate(`document.querySelector('${root} .map-tooltip').textContent.includes('Euro area')`));
	await button('Reset all');
	await keyboard(`${root} .map-marker[data-country="Hong Kong"]`); await wait(550);
	check('small-place markers participate in shared selection', (await active()) === 'Hong Kong' && await evaluate(`document.querySelector('${root} .country-row[data-country="Hong Kong"]').getAttribute('aria-pressed') === 'true'`));

	await button('Reset all');
	await evaluate(`document.querySelector('${root} .combined-table summary').click()`);
	check('combined table uses the exact comparable population', await evaluate(`document.querySelectorAll('${root} .combined-table tbody tr').length === 34`));
	await evaluate(`document.querySelector('${root} .combined-table th[aria-sort] button').click()`);
	check('country table sorting is alphabetical and accessible', await evaluate(`document.querySelector('${root} .combined-table th[aria-sort]').getAttribute('aria-sort')==='ascending' && document.querySelector('${root} .combined-table tbody th button').textContent === 'Australia'`));
	await keyboard(`${root} .combined-table tbody th button`); await wait(550);
	check('table country activation synchronizes charts, trend and pinned map details', (await active()) === 'Australia' && await evaluate(`document.querySelector('${root} .map-tooltip.pinned strong').textContent==='Australia' && document.querySelector('${root} .details h3').textContent.includes('Australia')`));
	await button('Reset all');
	await select('explore-end', 2022);
	await chooseCountry('Russia');
	await wait(550);
	const cameraBeforeCoverageLoss = await transform();
	await select('explore-end', 2024);
	check('year changes remove countries losing coverage with an explanation', (await selectedNames()).length === 0 && await evaluate(`document.querySelector('${root} .selection-notice').textContent.includes('Russia')`));
	// Data reviewer (MEDIUM): losing eligibility must not override a year change's camera preservation.
	await wait(550);
	check('year changes preserve the camera even when the focused country becomes unavailable', (await transform()) === cameraBeforeCoverageLoss);
	await button('Reset all');
	for (const name of ['Australia','Brazil','Britain','Canada','Chile','China','Colombia','Costa Rica']) await chooseCountry(name);
	await evaluate(`document.querySelector('${root} .country-row[data-country="Japan"]').click()`);
	check('any number of sequential selections retains only the latest country', (await selectedNames()).length === 1 && (await active()) === 'Japan' && await evaluate(`document.querySelectorAll('${root} .country-row[aria-pressed=\"true\"]').length===1 && document.querySelectorAll('${root} .bump-stage .country[aria-pressed=\"true\"]').length===1`));
	await button('Reset all');
	await keyboard(`${root} .bump-stage .country[data-country="Uruguay"]`); await wait(550);
	check('price-chart keyboard activation synchronizes other charts', (await active()) === 'Uruguay');

	// Real pointer dragging over a country must move the camera without toggling a selection.
	await button('Reset map view'); await wait(550);
	// A real click in a country shape pins details and selects it, independent of keyboard tests.
	await evaluate(`document.querySelector('${root} .map-stage').scrollIntoView({block:'center',behavior:'instant'})`); await wait(100);
	const point = await evaluate(`(() => {const el=document.querySelector('${root} .country-shape[data-country="Brazil"]'); const r=el.getBoundingClientRect(); return {x:r.x+r.width*.5,y:r.y+r.height*.4};})()`);
	check('pointer test lands in the Brazil country shape', await evaluate(`document.elementFromPoint(${point.x},${point.y})?.dataset.country === 'Brazil'`));
	await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
	await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
	await wait(550);
	check('real map pointer click selects and pins country details', (await active()) === 'Brazil' && await evaluate(`document.querySelector('${root} .map-tooltip.pinned strong').textContent === 'Brazil'`));
	await evaluate(`document.querySelector('${root} .close-tooltip').click()`);
	// Drag within the zoomed map so its camera is free to pan.
	const dragPoint = await evaluate(`(() => {const r=document.querySelector('${root} .map-stage').getBoundingClientRect();return {x:r.x+r.width*.55,y:r.y+r.height*.5};})()`);
	const beforeDrag = (await selectedNames()).join(',');
	const beforePan = await transform();
	await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...dragPoint });
	await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...dragPoint, button: 'left', clickCount: 1 });
	await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragPoint.x + 30, y: dragPoint.y + 20, button: 'left', buttons: 1 });
	await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragPoint.x + 30, y: dragPoint.y + 20, button: 'left', clickCount: 1 });
	await wait(100);
	check('map drag pans without toggling country selection', (await selectedNames()).join(',') === beforeDrag && (await transform()) !== beforePan);

	await button('Reset all'); await wait(550);
	check('Reset all restores years, region, selections, camera, and closed table', await evaluate(`document.querySelector('#explore-start').value==='2004' && document.querySelector('#explore-end').value==='2024' && document.querySelector('#explore-region').value==='All' && !document.querySelector('${root} .combined-table').open`) && (await selectedNames()).length === 0 && (await transform()) === 'translate(0,0) scale(1)');
	await chooseCountry('Japan');await wait(550);
	for (const [width,height,name] of [[1366,768,'combined-desktop'],[1280,800,'combined-laptop'],[1440,900,'combined-large-desktop'],[390,844,'combined-mobile'],[844,390,'combined-landscape']]) {
		await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 900 });
		await evaluate(`document.querySelector('${root}').scrollIntoView({block:'start',behavior:'instant'})`); await wait(250);
		check(`no page overflow at ${width}×${height}`, await evaluate(`document.documentElement.scrollWidth <= innerWidth`));
		check(`responsive chart layout at ${width}×${height}`, await evaluate(`getComputedStyle(document.querySelector('${root} .linked-charts')).gridTemplateColumns.split(' ').length === ${width >= 1200 ? 3 : 1}`));
		if(width>=1200) {
			await button('Reset all');await wait(550);
			await evaluate(`document.querySelector('${root}').scrollIntoView({block:'start',behavior:'instant'})`);await wait(250);
			await assertDesktopFit(`${width}×${height} empty`,false);
			await chooseCountry('Japan');await wait(550);
			await assertDesktopFit(`${width}×${height}`);
			for(const country of ['Indonesia','Uruguay']) {
				const pageY=await evaluate('scrollY');
				await keyboard(`${root} .bump-stage .country[data-country=\"${country}\"]`);await wait(550);
				check(`${width}×${height}: ${country} selection does not scroll page`,Math.abs((await evaluate('scrollY'))-pageY)<1);
				await assertDesktopFit(`${width}×${height} ${country}`);
			}
		}
		// Reference images show the selected chart without a transient keyboard tip.
		await evaluate('document.activeElement?.blur()');
		await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
		await wait(50);
		await screenshot(name);
	}
	await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
	await button('Reset all');
	await chooseCountry('Canada'); await wait(50);
	check('reduced-motion selection updates the camera immediately', (await transform()) !== 'translate(0,0) scale(1)');
	// Touch must be enabled before mount so d3 installs its touch gesture listeners.
	await send('Emulation.setDeviceMetricsOverride', { width:390,height:844,deviceScaleFactor:1,mobile:true });
	await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	const oldDocument = await evaluate('performance.timeOrigin');
	await send('Page.reload');
	await ready(`performance.timeOrigin !== ${oldDocument} && document.querySelectorAll('${root} .country-row').length === 34`, 'touch-mode loaded charts');
	await evaluate(`document.querySelector('${root} .map-stage').scrollIntoView({block:'center',behavior:'instant'})`); await wait(150);
	const tapPoint = await evaluate(`(()=>{const r=document.querySelector('${root} .country-shape[data-country="Brazil"]').getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.4}})()`);
	await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...tapPoint, id: 0, radiusX: 3, radiusY: 3 }] });
	await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(350);
	check('native touch country tap selects and pins details', (await active()) === 'Brazil' && await evaluate(`document.querySelector('${root} .map-tooltip.pinned strong').textContent === 'Brazil'`));
	await evaluate(`document.querySelector('${root} .close-tooltip').click()`);
	const pinchCenter = await evaluate(`(()=>{const r=document.querySelector('${root} .map-stage').getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.5}})()`);
	const touchBefore = await transform();
	const fingers = (distance) => [{ x:pinchCenter.x-distance,y:pinchCenter.y,id:0 },{ x:pinchCenter.x+distance,y:pinchCenter.y,id:1 }];
	await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(35) });
	await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(60) });
	await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(100);
	check('native pinch changes camera without changing selection', (await transform()) !== touchBefore && (await selectedNames()).join(',') === 'Brazil');
	await evaluate(`document.querySelector('${root} .line-chart').scrollIntoView({block:'center',behavior:'instant'})`); await wait(100);
	const trendPoint = await evaluate(`(()=>{const r=document.querySelectorAll('${root} .trend-point')[10].getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.5}})()`);
	await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...trendPoint,id:0,radiusX:2,radiusY:2 }] });
	await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(250);
	check('native trend-point tap exposes yearly values without changing country selection', await evaluate(`document.querySelector('${root} .trend-tooltip')?.textContent.includes('2009')`) && (await selectedNames()).join(',') === 'Brazil');
	await keyboard(`${root} .trend-point`, 'Escape');
	check('Escape dismisses annual trend details', await evaluate(`!document.querySelector('${root} .trend-tooltip')`));
	// Earlier individual exploration controls must never mutate the finale.
	await select('affordability-start', 2008);
	await evaluate(`document.querySelector('#price-explore select').value='Europe';document.querySelector('#price-explore select').dispatchEvent(new Event('change',{bubbles:true}))`); await wait(100);
	check('earlier exploration controls remain independent', await evaluate(`document.querySelector('#explore-start').value==='2004' && document.querySelector('#explore-region').value==='All'`) && (await selectedNames()).join(',') === 'Brazil');
	check('no browser runtime exceptions', !browser.events.some((event) => event.method === 'Runtime.exceptionThrown'));
	console.log(`${tests.length} browser checks passed:\n` + tests.map((name) => `- ${name}`).join('\n'));
} finally { await browser.close(); }
