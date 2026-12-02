// Regression checks for accepted cold-review findings; keep failures independent.
import assert from 'node:assert/strict';
import { launchBrowser } from './browser_driver.mjs';

const b = await launchBrowser(9449);
const root = '#explore';
const failures = [];
const passed = [];
async function run(name, action) {
	try { await action(); passed.push(name); }
	catch (error) { failures.push(`${name}: ${error.message}`); }
}
async function choose(id, value) {
	await b.evaluate(`(() => {const el=document.getElementById(${JSON.stringify(id)});el.value=${JSON.stringify(String(value))};el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
	await b.wait(100);
}
async function selectCountry(country) {
	await b.evaluate(`document.querySelector('${root} .country-row[data-country=${JSON.stringify(country)}]').click()`);
	await b.wait(100);
}
async function reset() { await b.evaluate(`Array.from(document.querySelectorAll('${root} button')).find(el=>el.textContent==='Reset all').click()`); await b.wait(550); }
const camera = () => b.evaluate(`document.querySelector('${root} .map-content').getAttribute('transform')`);
async function pin(country = 'Japan') {
	await b.evaluate(`document.querySelector('${root} [data-country=${JSON.stringify(country)}].country-shape').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
	await b.wait(550);
}

try {
	await b.send('Page.enable'); await b.send('Runtime.enable');
	await b.send('Emulation.setDeviceMetricsOverride', { width:1280,height:900,deviceScaleFactor:1,mobile:false });
	await b.send('Page.navigate', { url:(process.argv[2] ?? 'http://127.0.0.1:4173/bigmacflation-5609/')+'#explore' });
	for(let i=0;i<60;i++){ if(await b.evaluate(`!!document.querySelector('#explore-start')`)) break; await b.wait(100); }
	await b.wait(550);
	await run('Direct-link finale remains visible after asynchronous story loading (parent browser inspection)', async()=> {
		assert.ok(await b.evaluate(`document.querySelector('${root}').getBoundingClientRect().top < innerHeight`));
	});
	await run('Year eligibility loss preserves manual camera (data + skeptic, MEDIUM)', async()=> {
		await reset();await choose('explore-end',2022);await selectCountry('Russia');await b.wait(550);
		const before=await camera();await choose('explore-end',2024);await b.wait(550);assert.equal(await camera(),before);
	});
	await run('Reset map view dismisses details while preserving selection and both other charts (user revision)', async()=> {
		await reset();await pin();
		const otherCharts = () => b.evaluate(`JSON.stringify(['.bump-frame','.inflation-box'].map(selector=>document.querySelector('${root} '+selector).innerHTML))`);
		const before = await otherCharts();
		const barScroll = await b.evaluate(`document.querySelector('${root} .country-chart').scrollTop`);
		await b.evaluate(`Array.from(document.querySelectorAll('${root} button')).find(el=>el.textContent==='Reset map view').click()`);await b.wait(550);
		assert.ok(await b.evaluate(`!document.querySelector('${root} .map-tooltip') && document.querySelector('${root} .selection-summary').dataset.selectedCountry==='Japan'`));
		assert.equal(await camera(),'translate(0,0) scale(1)');
		assert.equal(await otherCharts(),before,'price and inflation content remain unchanged');
		assert.equal(await b.evaluate(`document.querySelector('${root} .country-chart').scrollTop`),barScroll);
	});
	await run('Map background click dismisses pinned details (skeptic, MEDIUM)', async()=> {
		await reset();await pin();
		await b.evaluate(`document.querySelector('${root} .world-map').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);await b.wait(50);
		assert.ok(await b.evaluate(`!document.querySelector('${root} .map-tooltip.pinned')`));
	});
	await run('Manual wheel interrupts an unfinished named camera transition (skeptic, HIGH)', async()=> {
		await reset();
		await b.evaluate(`document.querySelector('${root} .map-stage').scrollIntoView({block:'center',behavior:'instant'})`);await b.wait(100);
		await selectCountry('Japan');
		const point=await b.evaluate(`(()=>{const r=document.querySelector('${root} .map-stage').getBoundingClientRect();return{x:r.x+r.width*.6,y:r.y+r.height*.5}})()`);
		await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:-60,modifiers:2});await b.wait(50);
		const interrupted=await camera();await b.wait(550);assert.equal(await camera(),interrupted);
	});
	await run('Inflation yearly values have visible keyboard details (skeptic, MEDIUM)', async()=> {
		await reset();await selectCountry('Japan');
		assert.ok(await b.evaluate(`!!document.querySelector('${root} .line-chart circle[tabindex="0"]')`));
		await b.evaluate(`document.querySelector('${root} .line-chart circle[tabindex="0"]').focus()`);await b.wait(50);
		assert.ok(await b.evaluate(`document.querySelector('${root} .trend-tooltip')?.textContent.includes('2004')`));
	});
	await run('Zoomed map removes offscreen country tab stops (frontend, MEDIUM)', async()=> {
		await reset();await selectCountry('China');await b.wait(550);
		assert.ok(await b.evaluate(`(()=>{const svg=document.querySelector('${root} .world-map').getBoundingClientRect();return [...document.querySelectorAll('${root} .country-shape[tabindex="0"],${root} .map-marker[tabindex="0"]')].every(el=>{const r=el.getBoundingClientRect();return r.right>=svg.left&&r.left<=svg.right&&r.bottom>=svg.top&&r.top<=svg.bottom})})()`));
	});
	await run('Euro-member map button names include country identity (frontend, MEDIUM)', async()=> {
		await reset();
		assert.ok(await b.evaluate(`document.querySelector('${root} .country-shape[data-country="France"]').getAttribute('aria-label').startsWith('France.')`));
	});
	await run('Concave/multipart country bounds do not create invisible Tab stops (repair review, MEDIUM)', async()=> {
		for(const [focus,clipped] of [['Saudi Arabia','China'],['Costa Rica','United States']]){
			await reset();await selectCountry(focus);await b.wait(550);
			assert.ok(await b.evaluate(`document.querySelector('${root} .country-shape[data-country=${JSON.stringify(clipped)}]').getAttribute('tabindex')==='-1'`),`${clipped} remains a tab stop when focusing ${focus}`);
		}
	});
	await run('Selection from another chart opens map details (revision contract, HIGH)',async()=> {
		await reset();await selectCountry('Japan');await b.wait(550);
		assert.equal(await b.evaluate(`document.querySelector('${root} .map-tooltip.pinned strong')?.textContent`),'Japan');
	});
	await run('Repeated map activation clears shared selection and details (revision contract, HIGH)',async()=> {
		await reset();await pin();await pin();
		assert.ok(await b.evaluate(`document.querySelector('${root} .selection-summary').dataset.selectedCountry==='' && !document.querySelector('${root} .map-tooltip.pinned,${root} .line-chart,${root} .country-row[aria-pressed="true"]')`));
	});
	await run('Background dismissal preserves country trend (revision contract, MEDIUM)',async()=> {
		await reset();await pin();
		await b.evaluate(`document.querySelector('${root} .world-map').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);await b.wait(50);
		assert.ok(await b.evaluate(`document.querySelector('${root} .selection-summary').dataset.selectedCountry==='Japan' && !!document.querySelector('${root} .line-chart') && !document.querySelector('${root} .map-tooltip.pinned')`));
	});
	console.log(`${passed.length} review regression checks passed; ${failures.length} failed.`);
	for(const item of passed)console.log(`PASS ${item}`);
	for(const item of failures)console.log(`FAIL ${item}`);
	assert.equal(failures.length,0,'accepted review findings remain');
} finally { await b.close(); }
