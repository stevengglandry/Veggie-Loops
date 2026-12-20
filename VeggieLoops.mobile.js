/* Touch controls operate on the core studio's tracks and transport. */
(() => {
    if (window.frameElement?.dataset.veggieWavFrames) return;
    const query = matchMedia('(max-width: 760px), (max-width: 1024px) and (pointer: coarse)');
    const byId = id => document.getElementById(id);
    const studio = byId('mobile-studio');
    const trackPicker = byId('mobile-track');
    const barPicker = byId('mobile-bar');
    const stepGrid = byId('mobile-step-grid');
    const padGrid = byId('mobile-pad-grid');
    const scenePicker = byId('mobile-scene');
    const mobilePlay = byId('mobile-play');
    const mobileBpm = byId('mobile-bpm');
    const paneButtons = [...studio.querySelectorAll('[data-mobile-view]')];
    const notes = new Map();
    let view = 'steps';
    let trackId;
    let inputId;
    const inputPicker = byId('mobile-input-track');
    byId('mobile-new-input').onclick = () => { inputId = addInputTrack().id; scheduleRender(); };
    inputPicker.onchange = () => { inputId = inputPicker.value; render(); };
    let sceneSlot = 0;
    let displaySteps = [];
    let renderQueued = false;
    let playheadFrame = 0;
    let lastPlayhead = [];
    let zoom = 1;
    let paint = null;
    let pinch = null;
    let mode = 'tap';
    let voiceLane = null;
    const voice = byId('mobile-voice');
    const loop = byId('mobile-loop');
    const rate = byId('mobile-subdiv');
    const info = byId('mobile-step-info');
    const focus = byId('mobile-focus');
    function changeZoom(delta) {
        zoom = Math.max(0, Math.min(4, zoom + delta));
        stepGrid.style.setProperty('--cell-width', [22, 40, 50, 62, 76][zoom] + 'px');
        byId('mobile-zoom-out').disabled = zoom === 0;
        byId('mobile-zoom-in').disabled = zoom === 4;
    }
    byId('mobile-zoom-out').onclick = () => changeZoom(-1);
    byId('mobile-zoom-in').onclick = () => changeZoom(1);
    changeZoom(0);
    const editTools = ['paint', 'move', 'length', 'velocity'];
    for (const tool of editTools) {
        byId('mobile-' + tool).onclick = () => {
            mode = mode === tool ? 'tap' : tool;
            for (const name of editTools) byId('mobile-' + name).setAttribute('aria-pressed', mode === name);
            stepGrid.classList.toggle('painting', mode !== 'tap');
            showHint();
        };
    }
    function showHint() {
        info.textContent = mode === 'length' ? 'Drag right from a note to set its length. Tap for one step.'
            : mode === 'velocity' ? 'Drag up or down on a note to change its volume.'
            : mode === 'move' ? 'Drag a note to an empty step or another row.'
            : mode === 'paint' ? 'Drag to draw or erase. Turn Paint off to scroll.'
            : 'Tap a step to toggle. Tap a row to hear it. Swipe to scroll.';
    }
    focus.onclick = () => {
        const active = studio.classList.toggle('focused');
        focus.setAttribute('aria-pressed', active);
        focus.textContent = active ? 'Exit' : 'Focus';
    };
    loop.onchange = () => changeGridTiming(selectedTrack(), 'loopMultiplier', Number(loop.value));
    rate.onchange = () => changeGridTiming(selectedTrack(), 'subdiv', Number(rate.value));
    const instrument = byId('mobile-instrument');
    fill(instrument, Object.entries(instrumentTypes).filter(([, item]) => item.type !== 'audio')
        .map(([id, item]) => [item.name.toUpperCase(), id]), 'synthwave');
    byId('mobile-add').onclick = () => {
        pushUndo();
        const track = createTrack(instrument.value);
        state.tracks.push(track);
        refreshLookupMap();
        setTrack(track);
        view = 'steps';
        renderTracks();
        render();
    };

    function fill(select, options, requested) {
        const key = JSON.stringify(options);
        if (select.dataset.options !== key) {
            select.replaceChildren(...options.map(([label, value]) => new Option(label, value)));
            select.dataset.options = key;
        }
        const value = String(requested ?? '');
        select.value = options.some(([, v]) => String(v) === value) ? value : (options[0]?.[1] ?? '');
        select.disabled = !options.length;
    }

    function playableTracks() {
        return state.tracks.filter(track => instrumentTypes[track.typeId]?.type !== 'audio');
    }

    function selectedTrack() {
        const tracks = playableTracks();
        return tracks.find(track => track.id === trackId) || tracks[0];
    }

    function selectedSampler() {
        const tracks = playableTracks();
        return tracks.find(track => track.id === trackId && track.typeId === 'drumSet') ||
            tracks.find(track => track.typeId === 'drumSet');
    }

    function setTrack(track) {
        voiceLane = null;
        stepGrid.scrollTo(0, 0);
        trackId = track.id;
        state.activeTrackId = state.tracks.indexOf(track);
    }

    function editTrack(track, change) {
        pushUndo();
        change();
        renderTracks();
        scheduleRender();
    }

    function stepOn(step) { return !!(typeof step === 'object' ? step?.on : step); }

    function rowLabel(track, label, index) {
        if (instrumentTypes[track.typeId].type !== 'drum') return label;
        return track.typeId === 'drumSet' && isSamplerDrumVariant(track, index)
            ? getSamplerRowLabel(track, index) : getTrackRowDrumName(track, index);
    }

    function showVoice(track) {
        voice.hidden = voiceLane === null || !track;
        voice.querySelector('.track-scale')?.remove();
        if (voice.hidden) return;
        const melodic = instrumentTypes[track.typeId].type === 'synth';
        byId('mobile-drum').hidden = byId('mobile-style').hidden = melodic;
        if (melodic) {
            voice.prepend(createScaleControls(track));
            return;
        }
        const name = getTrackRowDrumName(track, voiceLane);
        fill(byId('mobile-drum'), drumTypeNames.map(n => [n, n]), name);
        fill(byId('mobile-style'), (drumStyles[name] || ['Default']).map((n,i) => [n,i]), getTrackRowVariantIndex(track, voiceLane));
    }
    byId('mobile-done').onclick = () => { voiceLane = null; paintSteps(selectedTrack()); };
    for (const id of ['mobile-drum', 'mobile-style']) {
        byId(id).onchange = () => {
            const track = selectedTrack();
            editTrack(track, () => {
                track.rowDrums[voiceLane] = byId('mobile-drum').value;
                track.rowStyles[voiceLane] = id === 'mobile-drum' ? 0 : Number(byId(id).value);
                trackElementCache.delete(track.id);
            });
            noteOn(track, voiceLane, audioCtx.currentTime, { length: 1 });
        };
    }
    function refreshCell(cell) {
        const {track, lane, index, button, remaining} = cell;
        const step = track.grid[lane]?.[index];
        const on = stepOn(step);
        const length = on ? Math.min(remaining, step.length || 1) : 0;
        const velocity = noteVelocity(step);
        if (cell.length === length && cell.velocity === velocity) return;
        cell.velocity = velocity;
        button.style.setProperty('--velocity', velocity);
        cell.length = length;
        button.setAttribute('aria-pressed', on);
        button.style.setProperty('--gate', length);
    }

    function paintSteps(track) {
        displaySteps = [];
        const {scrollLeft, scrollTop} = stepGrid;
        stepGrid.replaceChildren();
        showVoice(track);
        fill(loop, track ? loopSizes.map(n => [n + '×', n]) : [], track?.loopMultiplier);
        fill(rate, track ? gridRates.map(([value, label]) => [label, value]) : [], track?.subdiv);
        if (!track) {
            fill(barPicker, [], '');
            info.textContent = 'This session has no sequenced instrument tracks.';
            return;
        }
        showHint();
        const template = instrumentTypes[track.typeId];
        const rows = getTrackRows(track).map((label, i) => [rowLabel(track, label, i), i]);
        const bars = Math.max(1, Math.min(16, Number(track.loopMultiplier) || 1));
        fill(barPicker, Array.from({ length: bars }, (_, i) => [`Bar ${i + 1}`, i]), notes.get(track.id)?.bar);
        const bar = Number(barPicker.value);
        const subdiv = track.subdiv || 4;
        const count = Math.round(state.timeSignature * subdiv);
        const matrix = document.createElement('div');
        matrix.className = 'mobile-matrix';
        matrix.style.setProperty('--steps', count);
        const header = document.createElement('div');
        header.className = 'mobile-matrix-row mobile-matrix-header';
        const corner = document.createElement('span');
        corner.className = 'mobile-row-label';
        corner.textContent = template.type === 'drum' ? 'Sound' : 'Note';
        header.append(corner);
        for (let s=0;s<count;s++) {
            const label=document.createElement('span');
            label.textContent=s%subdiv===0 ? Math.floor(s/subdiv)+1 : '·';
            header.append(label);
        }
        matrix.append(header);
        for (const [name,lane] of rows) {
            const row=document.createElement('div');
            row.className='mobile-matrix-row';
            const label=document.createElement('button');
            label.className='mobile-row-label';
            label.textContent=name;
            label.classList.toggle('sharp', template.type === 'synth' && name.includes('#'));
            label.setAttribute('aria-pressed', lane === voiceLane && !voice.hidden);
            label.onclick = async () => {
                voiceLane = lane === voiceLane ? null : lane;
                paintSteps(track);
                if (audioCtx.state !== 'running') await audioCtx.resume();
                if (state.tracks.includes(track)) noteOn(track, lane, audioCtx.currentTime, { length: 1 });
            };
            row.append(label);
            for(let s=0;s<count;s++) {
                const index=bar*count+s;
                const button=document.createElement('button');
                button.type='button';
                button.className='mobile-cell '+(Math.floor(s/subdiv)%2?'alternate':'')+(s%subdiv===0?' beat-start':'');
                button.setAttribute('aria-label',`${name}, step ${s+1}, bar ${bar+1}`);
                button.disabled=!track.grid[lane];
                const cell={button,index,lane,track,remaining:count-s,offset:displaySteps.length};
                refreshCell(cell);
                button._mobileCell=cell;
                button.onclick=()=>{if(mode === 'tap') {pushUndo(); applyCell(cell,!stepOn(track.grid[lane]?.[index]));}};
                displaySteps.push(cell);
                row.append(button);
            }
            matrix.append(row);
        }
        stepGrid.append(matrix);
        stepGrid.scrollTo(scrollLeft, scrollTop);
    }
    function applyCell(cell, on, length = 1) {
        const {track, lane, index} = cell;
        if (!state.tracks.includes(track) || !track.grid[lane]) return;
        const old = track.grid[lane][index];
        if (stepOn(old) === on && (!on || (old.length || 1) === length)) return;
        track.grid[lane][index] = { ...(old || {}), on, length };
        markTrackCellDirty(track, lane, index);
        scheduleTrackGridUpdate(track);
        refreshCell(cell);
    }
    stepGrid.addEventListener('pointerdown', e => {
        const cell = e.target._mobileCell;
        if (mode === 'tap' || !cell || paint || e.button !== 0) return;
        e.preventDefault();
        if ((mode === 'velocity' || mode === 'move') && !cell.length) return;
        if (mode !== 'move') pushUndo();
        paint = { id: e.pointerId, cell, last: cell, on: mode === 'length' || !cell.length,
            startY:e.clientY, velocity:cell.velocity };
        stepGrid.setPointerCapture(e.pointerId);
        if (mode !== 'velocity' && mode !== 'move') applyCell(cell, paint.on);
    });
    function moveTarget(e) {
        const from = paint.cell;
        const target = document.elementFromPoint(e.clientX, e.clientY)?._mobileCell;
        if (from.track !== target?.track) return null;
        return noteMoves([{trackId:from.track.id, row:from.lane, step:from.index}],
            target.lane - from.lane, target.index - from.index);
    }
    stepGrid.addEventListener('pointermove', e => {
        if (paint?.id !== e.pointerId) return;
        if (mode === 'velocity') {
            const {track,lane,index} = paint.cell;
            setNoteVelocity(track, lane, index, paint.velocity + (paint.startY - e.clientY) / 90);
            refreshCell(paint.cell);
            info.textContent = 'Velocity ' + Math.round(paint.cell.velocity * 100) + '%';
            return;
        }
        const target = document.elementFromPoint(e.clientX, e.clientY)?._mobileCell;
        if (mode === 'move') {
            paint.last?.button.classList.remove('note-destination');
            paint.last = moveTarget(e) ? target : null;
            paint.last?.button.classList.add('note-destination');
            return;
        }
        if (!target || target === paint.last) return;
        if (mode === 'length') {
            applyCell(paint.cell, true, Math.max(1, target.index - paint.cell.index + 1));
        } else {
            const last = paint.last;
            if (target.lane === last.lane) {
                const dir = Math.sign(target.index - last.index);
                for (let i = last.index + dir; i !== target.index; i += dir) {
                    applyCell(displaySteps[last.offset + i - last.index], paint.on);
                }
            }
            applyCell(target, paint.on);
        }
        paint.last = target;
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
        stepGrid.addEventListener(event, e => {
            if (paint?.id !== e.pointerId) return;
            paint.last?.button.classList.remove('note-destination');
            if (mode === 'move' && event === 'pointerup') commitNoteMoves(moveTarget(e));
            paint = null;
        });
    }
    stepGrid.addEventListener('touchstart',e=>{
        if(e.touches.length===2 && mode === 'tap'){pinch={distance:Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY),zoom};e.preventDefault();}
    },{passive:false});
    stepGrid.addEventListener('touchmove',e=>{
        if(!pinch||e.touches.length!==2)return;
        e.preventDefault();
        const distance=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
        zoom=pinch.zoom;changeZoom(Math.round((distance-pinch.distance)/35));
    },{passive:false});
    for(const event of ['touchend','touchcancel'])stepGrid.addEventListener(event,()=>{pinch=null;});

    function paintPads(track) {
        padGrid.replaceChildren();
        const bank = byId('mobile-bank');
        byId('mobile-pad-rec').disabled = !track;
        bank.disabled = !track;
        bank.textContent = `Bank ${track?.samplerBank || 'A'}`;
        const info = byId('mobile-pad-info');
        info.textContent = track ? '' : 'This session has no Drum Set sampler. Load the demo in Project to try the pads.';
        if (!track) return;
        getSamplerBankPads(track.samplerBank || 'A').forEach((pad, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = pad.label || `Pad ${index + 1}`;
            button.onclick = async () => {
                try {
                    if (audioCtx.state !== 'running') await audioCtx.resume();
                    if (!state.tracks.includes(track)) return;
                    triggerSamplerKeyboardPad(track, index, audioCtx.currentTime);
                    if (state.isRecording && state.isPlaying) {
                        recordNote(track, index);
                        recordNote(track, index, false);
                    }
                    if (samplerUsesHeldGate(track)) {
                        noteOff(track, index, audioCtx.currentTime + 0.2);
                    }
                } catch {
                    info.textContent = 'Audio could not start. Try tapping Play first.';
                }
            };
            padGrid.append(button);
        });
    }

    function updateScene() {
        fill(scenePicker, Array.from({ length: 8 }, (_, i) =>
            [`Scene ${i + 1}${state.scenes[i] ? ' · Saved' : ''}`, i]), sceneSlot);
        byId('mobile-scene-save').disabled = !!sceneChainRun || state.isExporting || inputBusy();
        byId('mobile-scene-load').disabled = !state.scenes[sceneSlot] || !!sceneChainRun || state.isExporting || inputBusy();
    }

    function updateTransport() {
        mobilePlay.textContent = state.isPlaying ? 'Stop' : 'Play';
        byId('mobile-pad-rec').setAttribute('aria-pressed', state.isRecording);
        byId('mobile-pad-rec').textContent = state.isRecording ? 'Stop recording steps' : 'Record steps';
        if (document.activeElement !== mobileBpm) mobileBpm.value = state.bpm;
        studio.querySelectorAll('[data-mobile-action]').forEach(button => {
            const target = byId(button.dataset.mobileAction);
            button.disabled = target.disabled;
            const active = target.classList.contains('active');
            if (target.id === 'click-btn') button.setAttribute('aria-pressed', active);
            if (target.id === 'export-btn') button.textContent = active ? 'Stop recording' : 'Record live mix';
            if (target.id === 'load-demo-btn') button.textContent = target.disabled ? 'Loading demo…' : 'Load demo beat';
            if (target.id === 'wav-export-btn') button.textContent = target.disabled ? 'Rendering WAV…' : 'Export loop WAV';
        });
        if (view === 'scenes') updateScene();
        if (!playheadFrame && state.isPlaying && view === 'steps') playheadFrame = requestAnimationFrame(drawPlayhead);
    }

    function drawPlayhead() {
        playheadFrame = 0;
        if (!state.isPlaying || !query.matches || view !== 'steps') {
            lastPlayhead.forEach(b=>b.classList.remove('mobile-now'));
            lastPlayhead = [];
            return;
        }
        const first = displaySteps[0];
        if (first) {
            const { track } = first;
            const subdiv = track.subdiv || 4;
            const perBar = Math.round(state.timeSignature * subdiv);
            const ratio = Math.round(state.stepsPerBeat / subdiv);
            const stepDuration = 60 / state.bpm / state.stepsPerBeat;
            const actual = Math.max(0, Math.floor(state.currentStep - (nextNoteTime - audioCtx.currentTime) / stepDuration));
            const localStep = Math.floor(actual / ratio) % (perBar * (track.loopMultiplier || 1));
            if (lastPlayhead[0]?._mobileCell.index !== localStep || !lastPlayhead[0]?.isConnected) {
                lastPlayhead.forEach(b=>b.classList.remove('mobile-now'));
                lastPlayhead=displaySteps.filter(cell=>cell.index===localStep).map(cell=>cell.button);
                lastPlayhead.forEach(b=>b.classList.add('mobile-now'));
                if (track.randOnLoop || state.isRecording) displaySteps.forEach(refreshCell);
            }
        }
        playheadFrame = requestAnimationFrame(drawPlayhead);
    }

    function render() {
        renderQueued = false;
        if (!query.matches) { delete document.body.dataset.mobileView; return; }
        document.body.dataset.mobileView = view;
        paneButtons.forEach(button => {
            const pane = button.dataset.mobileView;
            button.setAttribute('aria-pressed', pane === view);
            byId('mobile-' + pane).hidden = pane !== view;
        });
        const track = selectedTrack();
        byId('mobile-undo').disabled = inputBusy();
        const showTrack = view === 'steps';
        byId('mobile-track-line').hidden = !showTrack;
        fill(trackPicker, playableTracks().map((item, i) =>
            [`${i + 1}. ${instrumentTypes[item.typeId].name}`, item.id]), track?.id);
        if (showTrack) {
            byId('mobile-mute').disabled = !track;
            byId('mobile-solo').disabled = !track;
            byId('mobile-mute').setAttribute('aria-pressed', !!track?.muted);
            byId('mobile-solo').setAttribute('aria-pressed', !!track?.solo);
            paintSteps(track);
        }
        if (view === 'pads') paintPads(selectedSampler());
        const inputs = state.tracks.filter(t => t.typeId === 'lineIn');
        const recording = inputs.find(t => t.lineInRecording || t.lineInBusy);
        const audioTab = studio.querySelector('[data-mobile-view="audio"]');
        audioTab.textContent = recording ? '● Rec' : inputs.some(t => t.lineInInputStream?.active) ? '● Mic' : 'Audio';
        audioTab.classList.toggle('line-in-recording', !!recording);
        const input = recording || inputs.find(t => t.id === inputId) || inputs[0];
        fill(inputPicker, inputs.map((t,i) => [`${i+1}. ${t.lineInClipName || 'Line In'}`, t.id]), input?.id);
        inputPicker.disabled = !input || !!recording;
        byId('mobile-new-input').disabled = !!recording;
        byId('mobile-input-panel').replaceChildren(...(view === 'audio' && input ? [createLineInPanel(input, true)] : []));
        updateTransport();
    }

    function scheduleRender() {
        if (renderQueued || !query.matches) return;
        renderQueued = true;
        requestAnimationFrame(render);
    }

    paneButtons.forEach(button => button.onclick = () => { view = button.dataset.mobileView; render(); });
    byId('mobile-pad-rec').onclick = () => {
        if (!state.isRecording) {
            pushUndo();
            setTrack(selectedSampler());
            if (!state.isPlaying) playBtn.click();
        }
        recBtn.click();
        updateTransport();
    };
    mobilePlay.onclick = () => {
        playBtn.click();
        if (!state.isPlaying && state.isRecording) recBtn.click();
        updateTransport();
    };
    mobileBpm.onchange = () => {
        const bpm = Math.round(mobileBpm.valueAsNumber);
        if (Number.isFinite(bpm)) {
            bpmInput.value = Math.max(20, Math.min(400, bpm));
            bpmInput.dispatchEvent(new Event('change'));
        }
        mobileBpm.value = state.bpm;
    };
    trackPicker.onchange = () => {
        const track = playableTracks().find(track => track.id === trackPicker.value);
        if (track) setTrack(track);
        render();
    };
    barPicker.onchange = () => {
        const track = selectedTrack();
        if (track) notes.set(track.id, { bar: Number(barPicker.value) });
        paintSteps(track);
    };
    byId('mobile-undo').onclick = () => { undo(); render(); };
    byId('mobile-mute').onclick = () => {
        const track = selectedTrack();
        if (track) editTrack(track, () => {
            track.muted = !track.muted;
            updateSoloMuteUI();
        });
    };
    byId('mobile-solo').onclick = () => {
        const track = selectedTrack();
        if (track) editTrack(track, () => { track.solo = !track.solo; updateSoloMuteUI(); });
    };
    byId('mobile-bank').onclick = () => {
        const track = selectedSampler();
        if (!track) return;
        editTrack(track, () => {
            track.samplerBank = track.samplerBank === 'A' ? 'B' : 'A';
            track.lastBuffer = null;
            trackElementCache.delete(track.id);
            preloadSamplerBank(track.samplerBank);
        });
    };
    scenePicker.onchange = () => { sceneSlot = Number(scenePicker.value); updateScene(); };
    byId('mobile-scene-save').onclick = () => {
        if (state.scenes[sceneSlot] && !confirm(`Replace Scene ${sceneSlot + 1}?`)) return;
        pushUndo();
        saveScene(sceneSlot);
        updateScene();
        byId('mobile-scene-info').textContent = `Saved Scene ${sceneSlot + 1}.`;
    };
    byId('mobile-scene-load').onclick = () => {
        if (state.isPlaying) playBtn.click();
        pushUndo();
        loadScene(sceneSlot);
        render();
        byId('mobile-scene-info').textContent = `Loaded Scene ${sceneSlot + 1}.`;
    };
    studio.querySelectorAll('[data-mobile-action]').forEach(button => {
        button.onclick = () => { byId(button.dataset.mobileAction).click(); updateTransport(); };
    });

    // Native activation in the phone panels instead of desktop spacebar/note bindings.
    studio.addEventListener('keydown', event => {
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
    });
    query.addEventListener('change', render);
    const observer = new MutationObserver(scheduleRender);
    observer.observe(byId('tracks-container'), { childList: true });
    observer.observe(byId('scene-container'), { childList: true });
    const transportObserver = new MutationObserver(updateTransport);
    for (const id of ['play-btn', 'rec-btn', 'export-btn', 'click-btn', 'wav-export-btn', 'load-demo-btn']) {
        transportObserver.observe(byId(id), { attributes: true, childList: true, attributeFilter: ['class', 'disabled'] });
    }
    render();
})();
