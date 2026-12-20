// Synthetic Chromium microphone only. No physical input or saved profile is used.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4399/VeggieLoops.html';
const errors = [];

async function exercise(browser, mobile) {
    const p = await browser.newPage({
        viewport: mobile ? {width:360,height:800} : {width:1366,height:768},
        isMobile: mobile, hasTouch: mobile, acceptDownloads: true
    });
    p.setDefaultTimeout(9000);
    p.on('pageerror', e=>errors.push(e.message));
    p.on('console', m=>{ if(m.type()==='error') errors.push(m.text()); });
    p.on('dialog', d=>{ if (d.type()!=='confirm') errors.push(d.message()); return d.accept(); });
    await p.goto(url);
    await p.reload();
    const panel = p.locator(mobile ? '#mobile-input-panel' : '.track[data-type-id=lineIn]');
    const button = title=>panel.locator('[data-tooltip-title="' + title + '"]');
    const click = locator=>mobile ? locator.tap() : locator.click();
    if (mobile) {
        await p.tap('[data-mobile-view=audio]');
        await p.tap('#mobile-new-input');
    } else await p.click('#input-btn');
    await panel.locator('.line-in-device').waitFor();
    assert(await p.evaluate(()=>!state.tracks.at(-1).lineInInputStream));
    await p.evaluate(()=>{
        const devices = navigator.mediaDevices;
        const original = devices.getUserMedia.bind(devices);
        devices.getUserMedia = async constraints=>{
            devices.getUserMedia = original;
            throw new DOMException('denied','NotAllowedError');
        };
    });
    await click(button('Record Input'));
    await panel.locator('.line-in-status').filter({hasText:'denied'}).waitFor();
    await click(button('Arm Input Meter'));
    await p.waitForFunction(()=>state.tracks.at(-1).lineInLevel > -55);
    assert(await p.evaluate(()=>{
        const t = state.tracks.at(-1);
        window.inputStream = t.lineInInputStream;
        return t.lineInMonitorNode.gain.value === 0 && !!window.inputStream;
    }));
    await click(button('Record Input'));
    await p.waitForFunction(()=>state.tracks.at(-1).lineInRecording);
    await p.waitForTimeout(mobile ? 1100 : 2350);
    if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS + '/rec-' + mobile + '.png'});
    if (mobile) await click(button('Record Input'));
    else await p.click('#input-btn');
    await p.waitForFunction(()=>!!state.tracks.at(-1).lineInBuffer && !inputBusy());
    const result = await p.evaluate(()=>{
        const t=state.tracks.at(-1), buffer=t.lineInBuffer;
        return {duration:buffer.duration, nonzero:buffer.getChannelData(0).some(s=>Math.abs(s)>.001),
            released:!inputStream.active && !t.lineInInputStream, loop:t.loopMultiplier};
    });
    console.log(mobile?'Phone':'Desktop',result);
    assert(result.released && result.nonzero && result.duration > .5);
    if (!mobile) assert(result.loop >= 2);
    await click(button('Preview Clip'));
    await p.waitForFunction(()=>!!state.tracks.at(-1).lineInActiveSource);
    if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS + '/clip-' + mobile + '.png'});
    await click(button('Preview Clip'));
    await p.waitForFunction(()=>!state.tracks.at(-1).lineInActiveSource);
    if (mobile) await p.tap('[data-mobile-view=project]');
    const saved = p.waitForEvent('download');
    await p.click(mobile?'[data-mobile-action=save-btn]':'#save-btn');
    const json = fs.readFileSync(await (await saved).path());
    assert.match(JSON.parse(json).tracks.at(-1).lineInClipDataUrl,/^data:audio/);
    await p.evaluate(()=>saveScene(0));
    const portable = p.waitForEvent('download');
    if (mobile) await p.tap('#mobile-portable');
    else await p.click('#save-btn',{modifiers:['Shift']});
    const wavJson = fs.readFileSync(await (await portable).path());
    const session = JSON.parse(wavJson);
    const take = session.tracks.at(-1).lineInClipDataUrl;
    assert.match(take,/^data:audio\/wav;base64,UklGR/);
    assert.equal(session.scenes[0].tracks.at(-1).lineInClipDataUrl,take);
    assert.equal(await p.evaluate(()=>state.tracks.at(-1).lineInClipDataUrl), JSON.parse(json).tracks.at(-1).lineInClipDataUrl);
    await p.reload();
    await p.setInputFiles('#session-load-input',{name:'portable.json',mimeType:'application/json',buffer:wavJson});
    await p.waitForFunction(()=>state.tracks.at(-1).lineInBuffer?.duration > .5);
    assert(await p.evaluate(()=>state.tracks.at(-1).lineInBuffer.getChannelData(0).some(x=>Math.abs(x)>.001)));
    const last = session.tracks.at(-1);
    last.audioClipWav = take.split(',')[1];
    delete last.lineInClipDataUrl;
    await p.reload();
    await p.setInputFiles('#session-load-input',{name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(session))});
    await p.waitForFunction(()=>state.tracks.at(-1).lineInBuffer?.duration > .5);
    await p.reload();
    await p.setInputFiles('#session-load-input',{name:'take.json',mimeType:'application/json',buffer:json});
    await p.waitForFunction(()=>!!state.tracks.at(-1).lineInBuffer);
    assert(await p.evaluate(()=>!state.tracks.at(-1).lineInInputStream));
    if (mobile) await p.tap('[data-mobile-view=project]');
    await p.click(mobile?'[data-mobile-action=export-btn]':'#export-btn');
    await p.waitForFunction(()=>state.isExporting && state.isPlaying);
    await p.waitForTimeout(4400);
    assert(await p.evaluate(()=>state.isExporting));
    const mix = p.waitForEvent('download');
    await p.click(mobile?'#mobile-play':'#export-btn');
    const bytes = fs.readFileSync(await (await mix).path());
    assert(await p.evaluate(async encoded=>{
        const buffer = await audioCtx.decodeAudioData(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer);
        return !state.isExporting && !state.isPlaying && buffer.duration > 4 && buffer.getChannelData(0).some(s=>Math.abs(s)>.0001);
    }, bytes.toString('base64')));
    await p.close();
}
(async()=>{
    const browser=await chromium.launch({channel:process.env.CHANNEL || 'msedge',
        args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    try {
        await exercise(browser,false);
        await exercise(browser,true);
        assert.deepEqual(errors,[]);
        console.log('OK denied/retry, meter, capture, release, preview, save/reopen, real-time mix download and decode');
    } finally { await browser.close(); }
})().catch(e=>{console.error(e,errors);process.exitCode=1;});
