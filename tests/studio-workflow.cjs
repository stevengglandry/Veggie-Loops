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
    if (process.env.SHOTS) {
        await page.waitForFunction(()=>!!state.tracks[0].lastBuffer);
        await page.waitForTimeout(400);
        await page.screenshot({path:process.env.SHOTS + '/studio-' + width + '.png'});
    }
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
    await page.waitForFunction(()=>{
        const c = state.tracks[0].adsrCanvas;
        return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3 && x>170);
    });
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
async function editing(browser) {
    const page = await open(browser,1366,768);
    await page.click('.help-btn');
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS + '/shortcuts.png'});
    await page.click('#help-modal button');
    const rows = page.locator('.grid-row');
    const source = rows.first().locator('.step').first();
    const middle = rows.first().locator('.step').nth(2);
    const dest = rows.nth(1).locator('.step').nth(5);
    await source.click();
    await middle.click();
    await page.evaluate(()=>Object.assign(state.tracks[0].grid[0][0],{velocity:.52, jitter:.04}));
    await source.locator('.step-inner').dragTo(middle);
    assert(await page.evaluate(()=>state.tracks[0].grid[0][0].on));
    await source.locator('.step-inner').dragTo(dest);
    await page.waitForFunction(()=>state.tracks[0].grid[1][5]?.on);
    assert(await page.evaluate(()=>{
        const grid = state.tracks[0].grid;
        return !grid[0][0]?.on && grid[0][2].on && grid[1][5].velocity===.52 && grid[1][5].jitter===.04;
    }));
    await page.keyboard.press('Control+z');
    await source.locator('.step-inner').waitFor();
    const panel = page.locator('.drawer-panel').first();
    await panel.locator('[data-tooltip-title="Modulation Target"]').selectOption('pan');
    assert.equal(await page.evaluate(()=>state.drawers[0].modTarget),'pan');
    await panel.locator('[data-tooltip-title="Wave Shape"]').selectOption('tri');
    await panel.locator('[data-tooltip-title="Modulation Rate"] input').fill('2');
    assert(await page.evaluate(()=>{
        const d = state.drawers[0];
        return d.waveRate===2 && getDrawerValueAt(d,.5)===0 && getDrawerValueAt(d,.25)===.5;
    }));
    await panel.locator('[data-tooltip-title="Tempo Sync"]').click();
    assert(await page.evaluate(()=>getDrawerProgress(state.drawers[0],.125)===.25));
    await page.keyboard.press('Control+z');
    assert(await page.evaluate(()=>state.drawers[0].sync));
    assert(await page.evaluate(()=>{
        const d = state.drawers[0];
        const t = state.tracks[0];
        t.loopMultiplier = 4;
        Object.assign(d,{connection:t.id, modTarget:'pan', waveType:'tri', waveRate:2, baseRate:3,
            modAmount:.42, sync:false, modSourceTarget:'rate', padPos:{x:.3,y:.4}});
        const snapshot = JSON.parse(JSON.stringify(getSessionData()));
        applySessionData(snapshot);
        const restored = state.drawers[0];
        if (getDrawerCycleSteps(restored)!==state.totalSteps*2) return false;
        pushUndo();
        restored.waveRate = 7;
        undo();
        return JSON.stringify(getSessionData().drawers) === JSON.stringify(snapshot.drawers);
    }));
    await page.evaluate(()=>{saveScene(0); saveScene(1);});
    await page.selectOption('#chain-scene-picker','0');
    await page.click('#chain-add');
    await page.selectOption('#chain-scene-picker','1');
    await page.click('#chain-add');
    const clips = page.locator('.arrangement-clip');
    await clips.first().locator('input').fill('3');
    await clips.first().locator('input').blur();
    await clips.first().locator('strong').dragTo(clips.last().locator('strong'));
    assert.deepEqual(await page.evaluate(()=>state.sceneChain),[{scene:1,repeats:1},{scene:0,repeats:3}]);
    await page.evaluate(()=>undo());
    assert.equal(await page.evaluate(()=>state.sceneChain[0].scene),0);
    assert(await page.evaluate(()=>{
        for (const t of state.tracks.slice(0,2)) {
            t.randFill = 1;
            t.grid.forEach(row=>row.fill(false));
            applyRandomizerFills(t,16,4,()=>({on:true,length:1}),()=>5,[]);
            if (!t.grid.some(row=>row[15]?.velocity===1) || t.grid.some(row=>row.slice(0,10).some(Boolean))) return false;
            const preserved = t.grid[0][0] = {on:true,length:2,velocity:.42};
            t.randMode = 'add';
            t.randStyle = 'bass';
            randomizeTrack(t);
            if (t.grid[0][0] !== preserved) return false;
        }
        const t = state.tracks[0];
        drawSamplerWaveform(t.samplerCanvas,t);
        const layer = samplerLayers.get(t.samplerCanvas);
        drawSamplerWaveform(t.samplerCanvas,t);
        return !!layer && samplerLayers.get(t.samplerCanvas) === layer;
    }));
    console.log('OK note move and collision, modulation round trip and loop sync, chain drag, fills, sampler cache');
    await page.close();
}
async function arrangement(browser) {
    const p = await open(browser,1440,900);
    await p.fill('#bpm-input','131');
    await p.dispatchEvent('#bpm-input','change');
    p.once('dialog',d=>d.dismiss());
    await p.click('#load-demo-btn');
    assert.equal(await p.inputValue('#bpm-input'),'131');
    p.once('dialog',d=>d.accept());
    await p.click('#load-demo-btn');
    await p.waitForFunction(()=>state.tracks[0].id==='trk_demo_0');
    const scenes = p.locator('#scene-container button');
    for (let i=0; i<2; i++) {
        await scenes.nth(i).click({modifiers:['Shift']});
        await scenes.nth(i).dragTo(p.locator('.arrangement-drop-slot'));
    }
    const clips = p.locator('.arrangement-clip');
    assert.equal(await clips.count(),2);
    await clips.last().locator('[data-action=earlier]').click();
    await clips.first().locator('input').fill('2');
    await clips.first().locator('input').press('Tab');
    await clips.first().locator('[data-action=unique]').click();
    assert(await p.evaluate(()=>state.scenes[1].tracks !== state.scenes[2].tracks));
    const download = p.waitForEvent('download');
    await p.click('#save-btn');
    const json = fs.readFileSync(await (await download).path());
    await p.reload();
    await p.setInputFiles('#session-load-input',{name:'chain.json',mimeType:'application/json',buffer:json});
    await p.waitForFunction(()=>state.sceneChain.length===2);
    assert.deepEqual(await p.evaluate(()=>state.sceneChain),[{scene:2,repeats:2},{scene:0,repeats:1}]);
    await p.click('#chain-play');
    const status = p.locator('#chain-status');
    await status.filter({hasText:'Playing Scene 3'}).waitFor();
    await status.filter({hasText:'Playing Scene 1'}).waitFor({timeout:12000});
    await status.filter({hasText:'Chain finished.'}).waitFor();
    assert(await p.evaluate(()=>!state.isPlaying));
    console.log('OK demo cancel/load, scene drag, repeat, unique, session reload, full chain playback');
    await p.close();
}
async function mobile(browser) {
    const p = await open(browser,390,844);
    const cells = p.locator('.mobile-cell');
    assert.equal(await cells.count(),256);
    await cells.first().tap();
    await p.tap('#mobile-move');
    await drag(p, cells.first(), cells.nth(18));
    await p.waitForFunction(()=>state.tracks[0].grid[1][2]?.on && !state.tracks[0].grid[0][0]?.on);
    await p.tap('#mobile-move');
    await cells.nth(18).tap();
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
        await p.tap('button[data-mobile-view=steps]');
        if (process.env.SHOTS && width===320) await p.screenshot({path:process.env.SHOTS + '/studio-320.png',animations:'disabled'});
        assert(await p.evaluate(()=>[...document.querySelectorAll('.mobile-grid-tools button')].every(b=>b.scrollWidth<=b.clientWidth+1)));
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
        await editing(browser);
        await mobile(browser);
        await arrangement(browser);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
})().catch(e=>{ console.error(e,errors); process.exitCode=1; });
