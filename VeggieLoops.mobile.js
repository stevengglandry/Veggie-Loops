/* Touch controls operate on the core studio's tracks and transport. */
(() => {
    if (window.frameElement?.dataset.veggieWavFrames) return;
    const query = matchMedia('(max-width: 760px), (max-width: 1024px) and (pointer: coarse)');
    const byId = id => document.getElementById(id);
    const studio = byId('mobile-studio');
    const trackPicker = byId('mobile-track');
    const lanePicker = byId('mobile-lane');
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
    let sceneSlot = 0;
    let displaySteps = [];
    let renderQueued = false;
    let playheadFrame = 0;
    let lastPlayhead = null;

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
        return track.typeId === 'drumSet' && isSamplerDrumVariant(track, index)
            ? getSamplerRowLabel(track, index) : label;
    }

    function paintSteps(track) {
        displaySteps = [];
        stepGrid.replaceChildren();
        const info = byId('mobile-step-info');
        if (!track) {
            fill(lanePicker, [], '');
            fill(barPicker, [], '');
            info.textContent = 'This session has no sequenced instrument tracks.';
            return;
        }
        info.textContent = '';
        const template = instrumentTypes[track.typeId];
        const rows = template.rows.map((label, i) => [rowLabel(track, label, i), i]);
        const preferredRow = notes.get(track.id)?.lane ?? Math.max(0, track.grid.findIndex(row => row.some(stepOn)));
        fill(lanePicker, rows, preferredRow);
        const lane = Number(lanePicker.value);
        const bars = Math.max(1, Math.min(16, Number(track.loopMultiplier) || 1));
        fill(barPicker, Array.from({ length: bars }, (_, i) => [`Bar ${i + 1}`, i]), notes.get(track.id)?.bar);
        const bar = Number(barPicker.value);
        const subdiv = track.subdiv || 4;
        for (let beat = 0; beat < state.timeSignature; beat++) {
            const block = document.createElement('div');
            block.className = 'mobile-beat';
            const label = document.createElement('span');
            label.className = 'mobile-beat-label';
            label.textContent = `Beat ${beat + 1}`;
            const cells = document.createElement('div');
            cells.className = 'mobile-beat-cells';
            cells.style.setProperty('--step-columns', Math.min(subdiv, 4));
            for (let sub = 0; sub < subdiv; sub++) {
                const inBar = beat * subdiv + sub;
                const index = bar * state.timeSignature * subdiv + inBar;
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = inBar + 1;
                button.setAttribute('aria-label', `Step ${inBar + 1}, bar ${bar + 1}`);
                button.setAttribute('aria-pressed', stepOn(track.grid[lane]?.[index]));
                button.disabled = !track.grid[lane];
                button.onclick = () => {
                    if (!state.tracks.includes(track) || !track.grid[lane]) return;
                    pushUndo();
                    const old = track.grid[lane][index];
                    const on = !stepOn(old);
                    track.grid[lane][index] = { ...(typeof old === 'object' && old ? old : { length: 1 }), on };
                    markTrackCellDirty(track, lane, index);
                    updateTrackGrid(track);
                    button.setAttribute('aria-pressed', on);
                    info.textContent = `Step ${inBar + 1} ${on ? 'on' : 'off'}.`;
                };
                displaySteps.push({ button, index, lane, track });
                cells.append(button);
            }
            block.append(label, cells);
            stepGrid.append(block);
        }
    }

    function paintPads(track) {
        padGrid.replaceChildren();
        const bank = byId('mobile-bank');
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
        byId('mobile-scene-save').disabled = !!sceneChainRun || state.isExporting;
        byId('mobile-scene-load').disabled = !state.scenes[sceneSlot] || !!sceneChainRun || state.isExporting;
    }

    function updateTransport() {
        mobilePlay.textContent = state.isPlaying ? 'Stop' : 'Play';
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
            lastPlayhead?.classList.remove('mobile-now');
            lastPlayhead = null;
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
            const current = displaySteps.find(cell => cell.index === localStep)?.button;
            if (current !== lastPlayhead) {
                lastPlayhead?.classList.remove('mobile-now');
                current?.classList.add('mobile-now');
                lastPlayhead = current;
            }
            // The main scheduler may randomize on repeat.
            for (const cell of displaySteps) {
                const on = String(stepOn(track.grid[cell.lane]?.[cell.index]));
                if (cell.button.getAttribute('aria-pressed') !== on) cell.button.setAttribute('aria-pressed', on);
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
        const showTrack = view === 'steps';
        byId('mobile-track-line').hidden = !showTrack;
        if (showTrack) {
            fill(trackPicker, playableTracks().map((item, i) =>
                [`${i + 1}. ${instrumentTypes[item.typeId].name}`, item.id]), track?.id);
            byId('mobile-mute').disabled = !track;
            byId('mobile-solo').disabled = !track;
            byId('mobile-mute').setAttribute('aria-pressed', !!track?.muted);
            byId('mobile-solo').setAttribute('aria-pressed', !!track?.solo);
            paintSteps(track);
        }
        if (view === 'pads') paintPads(selectedSampler());
        updateTransport();
    }

    function scheduleRender() {
        if (renderQueued || !query.matches) return;
        renderQueued = true;
        requestAnimationFrame(render);
    }

    paneButtons.forEach(button => button.onclick = () => { view = button.dataset.mobileView; render(); });
    mobilePlay.onclick = () => { playBtn.click(); updateTransport(); };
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
    function savePosition() {
        const track = selectedTrack();
        if (track) notes.set(track.id, { lane: Number(lanePicker.value), bar: Number(barPicker.value) });
        paintSteps(track);
    }
    lanePicker.onchange = barPicker.onchange = savePosition;
    byId('mobile-undo').onclick = () => { undo(); render(); };
    byId('mobile-mute').onclick = () => {
        const track = selectedTrack();
        if (track) editTrack(track, () => {
            track.muted = !track.muted;
            track.gainNode.gain.value = track.muted ? 0 : track.volume;
        });
    };
    byId('mobile-solo').onclick = () => {
        const track = selectedTrack();
        if (track) editTrack(track, () => { track.solo = !track.solo; });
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
    for (const id of ['play-btn', 'export-btn', 'click-btn', 'wav-export-btn', 'load-demo-btn']) {
        transportObserver.observe(byId(id), { attributes: true, childList: true, attributeFilter: ['class', 'disabled'] });
    }
    render();
})();
