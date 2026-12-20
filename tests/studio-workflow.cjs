// Run with Node and Playwright against an HTTP server serving this checkout.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4399/VeggieLoops.html';
const errors = [];
async function open(browser, width, height) {
    const touch = width < 1025;
    const page = await browser.newPage({viewport: {width,height}, isMobile: touch, hasTouch: touch});
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.goto(url);
    await page.reload();
    return page;
}
async function drag(page, from, to) {
    const a = await from.boundingBox(), b = await to.boundingBox();
    await page.mouse.move(a.x+10, a.y+10);
    await page.mouse.down();
    await page.mouse.move(b.x+10, b.y+10, {steps: 5});
    await page.mouse.up();
}
async function desktop(browser) {
    const page = await open(browser,1366,768);
    const min = page.locator('.track-min-btn').first();
    const pos = await min.boundingBox();
    for (let i=0; i<2; i++) {
        await min.click();
        const box = await min.boundingBox();
        assert(Math.abs(box.x-pos.x)<2 && Math.abs(box.y-pos.y)<2);
    }
    for (const bank of ['A','B','A']) {
        if (bank !== await page.evaluate(()=>state.tracks[0].samplerBank)) await page.locator('.sampler-bank-toggle').first().click();
        await page.waitForFunction(bank => state.tracks[0].samplerBank === bank && !!state.tracks[0].lastBuffer, bank);
        await page.waitForFunction(() => {
            const c = document.querySelector('.sampler-canvas');
            const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            return data.some((x,i) => i%4 === 0 && x>170 && data[i+1]>140);
        });
    }
    const first = page.locator('.grid-row').first();
    await page.locator('[data-control="track-loop"]').first().selectOption('4');
    assert.equal(await first.locator('.step').count(),64);
    await page.locator('[data-control="track-subdiv"]').first().selectOption('8');
    assert.equal(await first.locator('.step').count(),128);
    await first.locator('.step').last().click();
    assert(await page.evaluate(()=>state.tracks[0].grid[0][127].on));
    await page.locator('#sig-input').selectOption('3');
    assert(await page.evaluate(()=>state.tracks[0].grid[0][127].on));
    console.log('OK desktop rack, waveform A/B/A, grid resolution, meter, minimize');
    await page.close();
}
async function mobile(browser) {
    const p = await open(browser,390,844);
    const cells = p.locator('.mobile-cell');
    assert.equal(await cells.count(),256);
    await cells.first().tap();
    assert(await p.evaluate(()=>state.tracks[0].grid[0][0].on));
    await p.tap('#mobile-undo');
    await p.waitForSelector('.mobile-cell[aria-pressed=true]', {state:'hidden'});
    await p.tap('button.mobile-row-label');
    await p.selectOption('#mobile-drum','Snare');
    await p.tap('#mobile-done');
    assert.equal(await p.evaluate(()=>state.tracks[0].rowDrums[0]),'Snare');
    await p.tap('#mobile-paint');
    await drag(p, cells.first(), cells.nth(4));
    assert.equal(await p.locator('.mobile-cell[aria-pressed=true]').count(),5);
    await p.tap('#mobile-undo');
    await p.selectOption('#mobile-track',{index:1});
    await p.selectOption('#mobile-loop','2');
    await p.selectOption('#mobile-subdiv','1.333');
    await p.waitForSelector('#mobile-bar option[value="1"]',{state:'attached'});
    await p.selectOption('#mobile-bar','1');
    await p.tap('#mobile-length');
    await drag(p,cells.first(),cells.nth(3));
    assert.equal(await p.evaluate(()=>state.tracks[1].grid[0][5].length),4);
    await p.tap('#mobile-velocity');
    await drag(p,cells.first(),cells.nth(5));
    assert(await p.evaluate(()=>state.tracks[1].grid[0][5].velocity < 1));
    await p.tap('#mobile-velocity');
    await p.tap('button.mobile-row-label');
    await p.selectOption('#mobile-voice [data-control=track-local-key]', 'G');
    await p.selectOption('#mobile-voice [data-control=track-local-scale]', 'pentatonic');
    await p.waitForFunction(()=>document.querySelectorAll('.mobile-cell').length === 55);
    assert(await p.evaluate(()=>getEffectiveTrackKey(state.tracks[1]) === 'G' && state.tracks[1].grid.length === 11));
    await p.tap('#mobile-done');
    await p.tap('#mobile-focus');
    await p.setViewportSize({width:844,height:390});
    assert((await p.locator('#mobile-step-grid').boundingBox()).width>790);
    await p.tap('#mobile-focus');
    await p.setViewportSize({width:390,height:844});
    await p.tap('[data-mobile-view=pads]');
    await p.tap('#mobile-pad-rec');
    await p.tap('#mobile-pad-grid button');
    await p.tap('#mobile-play');
    assert(await p.evaluate(()=>state.tracks[0].grid[0].some(step=>step?.on) && !state.isRecording));
    await p.tap('#mobile-bank');
    await p.waitForFunction(()=>document.getElementById('mobile-bank').textContent==='Bank B');
    await p.tap('[data-mobile-view=project]');
    await p.tap('#mobile-add');
    assert.equal(await p.locator('#mobile-track option').count(),4);
    await p.tap('[data-mobile-view=project]');
    p.on('dialog', d=>{ if(d.type()!=='confirm') errors.push(d.message()); return d.accept(); });
    await p.tap('[data-mobile-action=load-demo-btn]');
    await p.waitForFunction(()=>state.tracks[0].id==='trk_demo_0');
    await p.tap('[data-mobile-view=steps]');
    await p.tap('#mobile-play');
    await p.waitForSelector('.mobile-now');
    await p.tap('#mobile-play');
    await p.tap('[data-mobile-view=scenes]');
    await p.tap('#mobile-scene-save');
    await p.tap('#chain-add');
    await p.tap('#chain-play');
    await p.waitForFunction(()=>state.isPlaying);
    await p.tap('#chain-play');
    await p.tap('[data-mobile-view=project]');
    const download = p.waitForEvent('download',{timeout:25000});
    await p.tap('[data-mobile-action=wav-export-btn]');
    const wav = fs.readFileSync(await (await download).path());
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(40),wav.readUInt32LE(28)*4);
    assert(wav.subarray(44).some(x=>x));
    for (const [width,height] of [[320,690],[360,800],[430,932],[844,390],[1024,768]]) {
        await p.setViewportSize({width,height});
        for (const tab of await p.locator('[data-mobile-view]').all()) {
            if (await tab.evaluate(t=>t.tagName!=='BUTTON')) continue;
            await tab.tap();
            assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        }
    }
    console.log('OK touch steps, row voice, paint/undo, dotted notes, gate, velocity, key/scale, focus, pads, add, demo, playback, scenes, WAV, viewport sweep');
    await p.close();
}
(async()=>{
    const browser = await chromium.launch({channel:process.env.CHANNEL || 'msedge'});
    try {
        await desktop(browser);
        await mobile(browser);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
})().catch(e=>{ console.error(e,errors); process.exitCode=1; });
