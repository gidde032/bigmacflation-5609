// Regression checks for accepted findings in the single-country revision review.
import assert from 'node:assert/strict';
import { launchBrowser } from './browser_driver.mjs';

const browser = await launchBrowser(9457);
const { evaluate, send, wait } = browser;
const root = '#explore';
const failures = [], passed = [];
async function run(name, action) {
	try { await action(); passed.push(name); }
	catch (error) { failures.push(`${name}: ${error.message}`); }
}
async function reset() {
	await evaluate(`Array.from(document.querySelectorAll('${root} button')).find(el=>el.textContent==='Reset all').click()`);
	await wait(100);
}
try {
	await send('Page.enable'); await send('Runtime.enable');
	await send('Emulation.setDeviceMetricsOverride', { width:1366,height:768,deviceScaleFactor:1,mobile:false });
	await send('Page.navigate', { url:(process.argv[2] ?? 'http://127.0.0.1:4173/bigmacflation-5609/')+'#explore' });
	for(let i=0;i<60;i++) { if(await evaluate(`document.querySelectorAll('${root} .country-row').length===34`)) break; await wait(100); }
	assert.equal(await evaluate(`document.querySelectorAll('${root} .country-row').length`),34,'comparison chart must load before regressions run');
	await wait(300);
	await run('Skeptical senior engineer HIGH: native wheel and hover preserve an unselected bar list position', async()=> {
		await reset();
		const point=await evaluate(`(()=>{const r=document.querySelector('${root} .country-chart').getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.5}})()`);
		await send('Input.dispatchMouseEvent', { type:'mouseMoved',...point });
		await send('Input.dispatchMouseEvent', { type:'mouseWheel',...point,deltaX:0,deltaY:160 });
		await wait(200);
		assert.ok(await evaluate(`document.querySelector('${root} .country-chart').scrollTop>100`));
		assert.equal(await evaluate(`document.querySelector('${root} .selection-summary').dataset.selectedCountry`),'');
	});
	await run('Skeptical senior engineer HIGH: hover preserves manual browsing away from the selected bar', async()=> {
		await reset();
		await evaluate(`document.querySelector('${root} .country-row[data-country="Japan"]').click()`);await wait(100);
		await evaluate(`document.querySelector('${root} .country-chart').scrollTop=0`);await wait(50);
		await evaluate(`document.querySelector('${root} .country-row[data-country="Poland"]').dispatchEvent(new PointerEvent('pointerenter'))`);await wait(100);
		assert.equal(await evaluate(`document.querySelector('${root} .country-chart').scrollTop`),0);
		assert.equal(await evaluate(`document.querySelector('${root} .selection-summary').dataset.selectedCountry`),'Japan');
	});
	await run('Reset all restores the bar list even when no country is selected', async()=> {
		await reset();
		await evaluate(`document.querySelector('${root} .country-chart').scrollTop=300`);await wait(50);
		await reset();
		assert.equal(await evaluate(`document.querySelector('${root} .country-chart').scrollTop`),0);
	});
	await run('Frontend MEDIUM: shrinking the viewport keeps the selected inflation bar visible', async()=> {
		// Keep the pointer away: an unrelated hover can mask the missing resize action.
		await send('Input.dispatchMouseEvent', { type:'mouseMoved',x:2,y:2 });
		await send('Emulation.setDeviceMetricsOverride', { width:1440,height:900,deviceScaleFactor:1,mobile:false });
		await reset();
		await evaluate(`document.querySelector('${root} .bump-stage .country[data-country="Japan"]').focus({preventScroll:true})`);
		await send('Input.dispatchKeyEvent', { type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r' });
		await send('Input.dispatchKeyEvent', { type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13 });
		await evaluate('document.activeElement?.blur()');await wait(100);
		await send('Emulation.setDeviceMetricsOverride', { width:1366,height:768,deviceScaleFactor:1,mobile:false });await wait(250);
		assert.ok(await evaluate(`(()=>{const c=document.querySelector('${root} .country-chart').getBoundingClientRect(),r=document.querySelector('${root} .country-row[data-country="Japan"]').getBoundingClientRect();return r.top>=c.top-1&&r.bottom<=c.bottom+1})()`));
		assert.equal(await evaluate(`document.querySelector('${root} .selection-summary').dataset.selectedCountry`),'Japan');
	});
	console.log(`${passed.length} revision review regression checks passed; ${failures.length} failed.`);
	for(const name of passed) console.log(`PASS ${name}`);
	for(const failure of failures) console.log(`FAIL ${failure}`);
	assert.equal(failures.length,0,'accepted revision review findings remain');
} finally { await browser.close(); }
