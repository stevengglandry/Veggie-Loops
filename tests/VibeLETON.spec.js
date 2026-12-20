const { test, expect } = require('@playwright/test');

test.describe('Veggie Loops App Tests', () => {
    test.beforeEach(async ({ page }) => {
        // Block external font requests as mentioned in memory guidelines
        await page.route('**/*.{ttf,woff,woff2}', route => route.abort());
        await page.route('https://fonts.googleapis.com/**', route => route.abort());
        await page.route('https://fonts.gstatic.com/**', route => route.abort());

        await page.goto('/VeggieLoops.html', { waitUntil: 'load' });
    });

    test('should render basic UI components', async ({ page }) => {
        // Verify header elements
        await expect(page.locator('.logo')).toHaveText('Veggie Loops');
        await expect(page.locator('#play-btn')).toBeVisible();
        await expect(page.locator('#rec-btn')).toBeVisible();

        // Verify workspace elements
        await expect(page.locator('#tracks-container')).toBeVisible();
        await expect(page.locator('#drawers-container')).toBeVisible();
        await expect(page.locator('#fx-aside')).toBeVisible();
    });

    test('should show relevant hotkeys in hover tooltips', async ({ page }) => {
        const tooltip = page.locator('#tooltip');
        const hotkey = page.locator('#tooltip .tooltip-hotkey kbd');

        await page.locator('#play-btn').hover();
        await expect(tooltip).toBeVisible();
        await expect(hotkey).toHaveText('Space');

        const octBadge = page.locator('#tracks-container > .track').first().locator('[id^="oct_"]');
        await expect(octBadge).toBeVisible();
        await octBadge.hover();
        await expect(tooltip).toContainText('Track Octave');
        await expect(hotkey).toHaveText('Z: down / X: up');

        const firstSceneBtn = page.locator('#scene-container button').first();
        await expect(firstSceneBtn).toBeVisible();
        await firstSceneBtn.hover();
        await expect(hotkey).toHaveText('Click: load / Shift+Click: save');

        const firstSamplerKey = page.locator('.track[data-type-id="drumSet"] .mpc-key[role="button"]').first();
        await expect(firstSamplerKey).toBeVisible();
        await firstSamplerKey.hover();
        await expect(tooltip).toContainText('PAD 01');
        await expect(hotkey).toHaveText('A');
    });

    test('should load default tracks', async ({ page }) => {
        const tracks = page.locator('.track');
        await expect(tracks).toHaveCount(3);

        const defaults = await page.evaluate(() => ({
            trackTypes: state.tracks.map(track => track.typeId),
            auxPercName: instrumentTypes.auxPerc?.name,
        }));
        expect(defaults.trackTypes).toEqual(['drumSet', 'synthwave', 'bass']);
        expect(defaults.auxPercName).toBe('Aux Perc');
        await expect(page.locator('select option[value="auxPerc"]').first()).toHaveText('AUX PERC');

        await expect(page.locator('.add-track-btn')).toBeVisible();
    });

    test('should add a new instrument track when clicking the add button', async ({ page }) => {
        const initialTrackCount = await page.locator('.track').count();

        // Click the add track button
        await page.click('.add-track-btn');

        // Track count should increase by 1
        const newTrackCount = await page.locator('.track').count();
        expect(newTrackCount).toBe(initialTrackCount + 1);
    });

    test('should not create a zombie track when changing the second instrument to Drum Set', async ({ page }) => {
        const initial = await page.evaluate(() => ({
            stateTrackCount: state.tracks.length,
            domTrackCount: document.querySelectorAll('#tracks-container > .track').length,
        }));

        const secondTrack = page.locator('#tracks-container > .track').nth(1);
        await expect(secondTrack).toBeVisible();

        const restoreButton = secondTrack.locator('.track-min-btn[aria-label="Restore track"]');
        if (await restoreButton.count()) await restoreButton.click();

        const typeSelect = secondTrack.locator('.track-header select').first();
        await expect(typeSelect).toBeVisible();
        await typeSelect.selectOption('drumSet');

        const result = await page.evaluate(() => {
            const trackEls = Array.from(document.querySelectorAll('#tracks-container > .track'));
            const domIds = trackEls.map(el => el.id);
            return {
                stateTrackCount: state.tracks.length,
                domTrackCount: trackEls.length,
                uniqueDomIdCount: new Set(domIds).size,
                secondType: state.tracks[1]?.typeId,
                drumSetCount: state.tracks.filter(track => track.typeId === 'drumSet').length,
            };
        });

        expect(result.stateTrackCount).toBe(initial.stateTrackCount);
        expect(result.domTrackCount).toBe(initial.domTrackCount);
        expect(result.uniqueDomIdCount).toBe(result.domTrackCount);
        expect(result.secondType).toBe('drumSet');
        expect(result.drumSetCount).toBeGreaterThanOrEqual(2);
    });

    test('should expose separate drum type and variant selectors for drum rows', async ({ page }) => {
        const drumTrack = page.locator('.track[data-type-id="drumSet"]');
        await expect(drumTrack).toBeVisible();

        const firstRow = drumTrack.locator('.grid-row').first();
        await expect(firstRow.locator('.row-label')).toHaveCount(0);
        await expect(firstRow.locator('.drum-row-controls')).toHaveCount(1);

        const selectors = firstRow.locator('select');
        await expect(selectors).toHaveCount(2);

        const drumSelect = firstRow.locator('select[aria-label="Drum type for row 1"]');
        const variantSelect = firstRow.locator('select[aria-label="Drum variant for row 1"]');
        await expect(drumSelect).toHaveValue('Kick');
        await expect(variantSelect).toHaveValue('0');

        const drumOptions = await drumSelect.locator('option').evaluateAll(options => options.map(option => option.value));
        expect(drumOptions).toContain('Snare');
        expect(drumOptions).toContain('Beep');

        await drumSelect.selectOption('Snare');
        await expect(variantSelect.locator('option')).toHaveCount(4);
        await expect(variantSelect).toHaveValue('0');

        await variantSelect.selectOption('1');
        const stateResult = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            return {
                rowDrum: track.rowDrums[0],
                rowStyle: track.rowStyles[0],
                variant: drumStyles[track.rowDrums[0]][track.rowStyles[0]],
            };
        });

        expect(stateResult).toEqual({ rowDrum: 'Snare', rowStyle: 1, variant: '808 Snap' });
    });

    test('should label sampler keyboard keys with matching computer keys', async ({ page }) => {
        const labels = await page.locator('.track[data-type-id="drumSet"] .sampler-keys .computer-key-label').evaluateAll(nodes =>
            nodes.map(node => node.textContent)
        );

        expect(labels).toEqual(['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K', 'O', 'L', ';', 'P']);

        const positions = await page.locator('.track[data-type-id="drumSet"] .sampler-keys .mpc-key').evaluateAll(nodes =>
            nodes.map(node => ({ row: node.style.gridRow, col: node.style.gridColumn }))
        );
        expect(positions[0]).toEqual({ row: '2', col: '2 / span 2' });
        expect(positions[1]).toEqual({ row: '1', col: '3 / span 2' });
        expect(positions[15]).toEqual({ row: '2', col: '20 / span 2' });

        const keyboard = page.locator('.track[data-type-id="drumSet"] .sampler-keys');
        const initialBox = await keyboard.boundingBox();
        expect(initialBox).not.toBeNull();
        expect(Math.round(initialBox.width)).toBe(358);
        expect(Math.round(initialBox.height)).toBe(56);

        await page.setViewportSize({ width: 1100, height: 720 });
        const resizedBox = await keyboard.boundingBox();
        expect(resizedBox).not.toBeNull();
        expect(Math.round(resizedBox.width)).toBe(358);
        expect(Math.round(resizedBox.height)).toBe(56);

        const keyboardGap = await keyboard.evaluate(keys => {
            const editor = keys.previousElementSibling;
            return Math.round(keys.getBoundingClientRect().top - editor.getBoundingClientRect().bottom);
        });
        expect(keyboardGap).toBe(10);

        const keyboardMap = await page.evaluate(() => getKeyboardMap());
        expect(keyboardMap[';']).toBe(15);
        expect(keyboardMap.p).toBeUndefined();
        await expect(page.locator('.track[data-type-id="drumSet"] .sampler-keys .display-only .computer-key-label')).toHaveText('P');
    });

    test('should trigger sampler bank pads directly from the computer-key slots', async ({ page }) => {
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            if (!track) return null;

            const originalTriggerSamplerPad = triggerSamplerPad;
            const captured = [];
            try {
                triggerSamplerPad = function patchedTriggerSamplerPad(padData, localGain, time, voice, targetTrack) {
                    captured.push({ bank: targetTrack.samplerBank, file: padData.file, label: padData.label });
                };

                track.samplerBank = 'B';
                triggerSamplerKeyboardPad(track, 0, audioCtx.currentTime);
                triggerSamplerKeyboardPad(track, 15, audioCtx.currentTime);

                track.samplerBank = 'A';
                triggerSamplerKeyboardPad(track, 5, audioCtx.currentTime);
                triggerSamplerKeyboardPad(track, 7, audioCtx.currentTime);
                triggerSamplerKeyboardPad(track, 13, audioCtx.currentTime);
                triggerSamplerKeyboardPad(track, 15, audioCtx.currentTime);
            } finally {
                triggerSamplerPad = originalTriggerSamplerPad;
            }
            return captured;
        });

        expect(result).toEqual([
            { bank: 'B', file: 'Guitar-01_first.wav', label: 'First' },
            { bank: 'B', file: 'Guitar-16_sixteenth.wav', label: 'Sixteenth' },
            { bank: 'A', file: 'Perc-06_pc-cabasa.wav', label: 'Perc 06' },
            { bank: 'A', file: 'Metal-FX-08_fx-fm-metal.wav', label: 'Metal FX 08' },
            { bank: 'A', file: 'Blip-14_fx-blip.wav', label: 'Blip 14' },
            { bank: 'A', file: 'Ride-FX-16_fx-chorus-ride.wav', label: 'Ride FX 16' },
        ]);
    });

    test('should expose sampler playback mode toggles under the keyboard', async ({ page }) => {
        const labels = await page.locator('.track[data-type-id="drumSet"] .sampler-mode-btn').evaluateAll(nodes =>
            nodes.map(node => ({
                text: node.textContent,
                mode: node.dataset.samplerMode || null,
                reverse: node.dataset.samplerReverse || null,
                pressed: node.getAttribute('aria-pressed'),
            }))
        );

        expect(labels).toEqual([
            { text: 'ONE-SHOT', mode: 'oneShot', reverse: null, pressed: 'true' },
            { text: 'GATE', mode: 'gate', reverse: null, pressed: 'false' },
            { text: 'LOOP', mode: 'loop', reverse: null, pressed: 'false' },
            { text: 'REVERSE', mode: null, reverse: 'true', pressed: 'false' },
        ]);

        const layout = await page.evaluate(() => {
            const track = document.querySelector('.track[data-type-id="drumSet"]');
            const keys = track?.querySelector('.sampler-keys');
            const pitch = track?.querySelector('[data-control="samplerPitch"]');
            const modes = track?.querySelector('.sampler-mode-toggles');
            if (!keys || !pitch || !modes) return null;
            return {
                modesBelowKeys: modes.getBoundingClientRect().top > keys.getBoundingClientRect().bottom,
                modesRightOfPitch: modes.getBoundingClientRect().left > pitch.getBoundingClientRect().right,
            };
        });

        expect(layout).toEqual({ modesBelowKeys: true, modesRightOfPitch: true });

        await page.locator('.track[data-type-id="drumSet"] .sampler-mode-btn[data-sampler-mode="gate"]').click();
        await page.locator('.track[data-type-id="drumSet"] .sampler-mode-btn[data-sampler-reverse="true"]').click();
        const stateResult = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            return {
                mode: track.samplerMode,
                reverse: track.samplerReverse,
            };
        });
        expect(stateResult).toEqual({ mode: 'gate', reverse: true });
        await expect(page.locator('.track[data-type-id="drumSet"] .sampler-mode-btn[data-sampler-mode="gate"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.track[data-type-id="drumSet"] .sampler-mode-btn[data-sampler-reverse="true"]')).toHaveAttribute('aria-pressed', 'true');
    });

    test('should apply gate loop and reverse sampler playback modes', async ({ page }) => {
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            if (!track) return null;

            const buffer = audioCtx.createBuffer(1, 4, audioCtx.sampleRate);
            buffer.getChannelData(0).set([0.1, 0.2, 0.3, 0.4]);
            const originalTriggerSamplerPad = triggerSamplerPad;
            try {
                triggerSamplerPad = function patchedTriggerSamplerPad(padData, localGain, time, voice, targetTrack) {
                    playSamplerBuffer(buffer, localGain, time, voice, targetTrack);
                };

                track.samplerMode = 'gate';
                track.samplerReverse = false;
                const gateVoice = triggerSamplerKeyboardPad(track, 0, audioCtx.currentTime);
                const gateActiveBeforeOff = state.activeNotes.has(gateVoice.id);
                noteOff(track, 0, audioCtx.currentTime);
                const gateActiveAfterOff = state.activeNotes.has(gateVoice.id);

                track.samplerMode = 'loop';
                track.samplerReverse = true;
                const loopVoice = triggerSamplerKeyboardPad(track, 1, audioCtx.currentTime);
                const loopSource = loopVoice.nodes[0];
                const loopSamples = Array.from(loopSource.buffer.getChannelData(0)).map(value => Number(value.toFixed(1)));
                noteOff(track, 1, audioCtx.currentTime);

                return {
                    gateOneShot: gateVoice.oneShot,
                    gateActiveBeforeOff,
                    gateActiveAfterOff,
                    loopOneShot: loopVoice.oneShot,
                    loopEnabled: loopSource.loop,
                    loopSamples,
                };
            } finally {
                triggerSamplerPad = originalTriggerSamplerPad;
            }
        });

        expect(result).toEqual({
            gateOneShot: false,
            gateActiveBeforeOff: true,
            gateActiveAfterOff: false,
            loopOneShot: false,
            loopEnabled: true,
            loopSamples: [0.4, 0.3, 0.2, 0.1],
        });
    });

    test('should hydrate legacy track snapshots with schema defaults', async ({ page }) => {
        const result = await page.evaluate(() => {
            const originalSession = getSessionData();
            const legacyTrack = {
                typeId: 'drumSet',
                id: 'legacy_drum_track',
                volume: 0.42,
                grid: originalSession.tracks[0].grid,
            };

            try {
                applySessionData({
                    ...originalSession,
                    activeTrackId: 0,
                    tracks: [legacyTrack],
                });

                const track = state.tracks[0];
                const saved = serializeTrack(track);
                return {
                    typeId: track.typeId,
                    id: track.id,
                    volume: track.volume,
                    samplerMode: track.samplerMode,
                    samplerReverse: track.samplerReverse,
                    samplerGain: track.samplerGain,
                    samplerPan: track.samplerPan,
                    rowCount: track.grid.length,
                    stepCount: track.grid[0].length,
            savedSchemaVersion: saved.schemaVersion,
                    savedSamplerMode: saved.samplerMode,
                    savedSamplerReverse: saved.samplerReverse,
                };
            } finally {
                applySessionData(originalSession);
            }
        });

        expect(result).toEqual({
            typeId: 'drumSet',
            id: 'legacy_drum_track',
            volume: 0.42,
            samplerMode: 'oneShot',
            samplerReverse: false,
            samplerGain: 1,
            samplerPan: 0,
            rowCount: 16,
            stepCount: 256,
            savedSchemaVersion: 3,
            savedSamplerMode: 'oneShot',
            savedSamplerReverse: false,
        });
    });

    test('should light sampler keyboard keys in teal when triggered', async ({ page }) => {
        const styles = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            if (!track) return null;
            const originalTriggerSamplerPad = triggerSamplerPad;
            try {
                triggerSamplerPad = function patchedTriggerSamplerPad() {};
                triggerSamplerKeyboardPad(track, 1, audioCtx.currentTime);
                const keyEl = document.getElementById(`key_${track.id}_1`);
                const labelEl = keyEl?.querySelector('.computer-key-label');
                const keyStyle = keyEl ? getComputedStyle(keyEl) : null;
                const labelStyle = labelEl ? getComputedStyle(labelEl) : null;
                return {
                    isActive: keyEl?.classList.contains('active') || false,
                    backgroundColor: keyStyle?.backgroundColor || '',
                    borderColor: keyStyle?.borderColor || '',
                    boxShadow: keyStyle?.boxShadow || '',
                    labelColor: labelStyle?.color || '',
                };
            } finally {
                triggerSamplerPad = originalTriggerSamplerPad;
            }
        });

        expect(styles).not.toBeNull();
        expect(styles.isActive).toBe(true);
        expect(styles.backgroundColor).toBe('rgb(0, 242, 255)');
        expect(styles.borderColor).toBe('rgb(0, 242, 255)');
        expect(styles.boxShadow).toContain('rgb(0, 242, 255)');
        expect(styles.labelColor).toBe('rgb(0, 0, 0)');
    });

    test('should rebuild piano roll steps when changing track loop multiplier', async ({ page }) => {
        const drumTrack = page.locator('.track[data-type-id="drumSet"]');
        await expect(drumTrack).toBeVisible();

        const firstRow = drumTrack.locator('.grid-row').first();
        await expect(firstRow.locator('.step')).toHaveCount(32);

        await drumTrack.locator('select[data-control="track-loop"]').selectOption('4');
        await expect(firstRow.locator('.step')).toHaveCount(64);

        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            return {
                loopMultiplier: track.loopMultiplier,
                gridCellCount: track.gridCells[0].length,
            };
        });

        expect(result).toEqual({ loopMultiplier: 4, gridCellCount: 64 });
    });

    test('should rebuild piano roll steps when changing track subdivision', async ({ page }) => {
        const drumTrack = page.locator('.track[data-type-id="drumSet"]');
        await expect(drumTrack).toBeVisible();

        const firstRow = drumTrack.locator('.grid-row').first();
        await expect(firstRow.locator('.step')).toHaveCount(32);

        await drumTrack.locator('select[data-control="track-subdiv"]').selectOption('8');
        await expect(firstRow.locator('.step')).toHaveCount(64);

        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            return {
                subdiv: track.subdiv,
                gridCellCount: track.gridCells[0].length,
            };
        });

        expect(result).toEqual({ subdiv: 8, gridCellCount: 64 });
    });

    test('should expose per-instrument key scale controls that default to global', async ({ page }) => {
        const trackId = await page.evaluate(() => {
            const index = state.tracks.findIndex(t => t.typeId === 'synthwave');
            state.activeTrackId = index;
            state.tracks[index].minimized = false;
            renderTracks();
            return state.tracks[index].id;
        });
        const synthTrack = page.locator(`#track_${trackId}`);

        const keySelect = synthTrack.locator('select[data-control="track-local-key"]');
        const scaleSelect = synthTrack.locator('select[data-control="track-local-scale"]');
        await expect(keySelect).toHaveValue('global');
        await expect(scaleSelect).toHaveValue('global');

        await keySelect.selectOption('G');
        await scaleSelect.selectOption('pentatonic');

        const result = await page.evaluate((id) => {
            const track = state.tracks.find(t => t.id === id);
            return {
                localKey: track.localKey,
                localScale: track.localScale,
                rows: getTrackRows(track).length,
                keyboardRoot: getEffectiveTrackKey(track),
            };
        }, trackId);

        expect(result).toEqual({ localKey: 'G', localScale: 'pentatonic', rows: 11, keyboardRoot: 'G' });
    });

    test('should arrange saved loops by dragging loop buttons into the song map', async ({ page }) => {
        await page.locator('.track[data-type-id="drumSet"] .grid-row').first().locator('.step').first().click();
        const firstLoop = page.locator('#scene-container button').first();
        await page.keyboard.down('Shift');
        await firstLoop.click();
        await page.keyboard.up('Shift');

        const dropSlot = page.locator('#arrangement-map .arrangement-drop-slot');
        await firstLoop.dragTo(dropSlot);

        await expect(page.locator('#arrangement-map .arrangement-clip')).toHaveCount(1);
        const result = await page.evaluate(() => ({
            clipCount: state.arrangementClips.length,
            firstSceneIdx: state.arrangementClips[0]?.sceneIdx,
            previewCells: document.querySelectorAll('#arrangement-map .arrangement-preview-cell.on').length,
        }));

        expect(result.clipCount).toBe(1);
        expect(result.firstSceneIdx).toBe(0);
        expect(result.previewCells).toBeGreaterThan(0);
    });

    test('should toggle target track mute solo and selection with keyboard shortcuts', async ({ page }) => {
        const result = await page.evaluate(() => ({
            activeBefore: state.activeTrackId,
            firstMuted: state.tracks[0].muted,
            firstSolo: state.tracks[0].solo,
        }));
        expect(result).toEqual({ activeBefore: 0, firstMuted: false, firstSolo: false });

        await page.keyboard.press('m');
        await expect.poll(async () => page.evaluate(() => state.tracks[0].muted)).toBe(true);

        await page.keyboard.press('/');
        await expect.poll(async () => page.evaluate(() => state.tracks[0].solo)).toBe(true);

        await page.keyboard.press('Tab');
        await expect.poll(async () => page.evaluate(() => ({
            activeTrackId: state.activeTrackId,
            firstMinimized: state.tracks[0].minimized,
            secondMinimized: state.tracks[1].minimized,
        }))).toEqual({
            activeTrackId: 1,
            firstMinimized: true,
            secondMinimized: false,
        });

        await page.keyboard.press('Shift+Tab');
        await expect.poll(async () => page.evaluate(() => ({
            activeTrackId: state.activeTrackId,
            firstMinimized: state.tracks[0].minimized,
            secondMinimized: state.tracks[1].minimized,
        }))).toEqual({
            activeTrackId: 0,
            firstMinimized: false,
            secondMinimized: true,
        });
    });

    test('should show velocity view while shift is held and edit note velocity from the top edge', async ({ page }) => {
        const trackId = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'synthwave');
            track.minimized = false;
            track.grid.forEach(row => row.fill(false));
            track.grid[0][0] = { on: true, length: 1, velocity: 1 };
            renderTracks();
            return track.id;
        });

        const note = page.locator(`#track_${trackId} .grid-row`).first().locator('.step[data-step="0"] .step-inner');
        await expect(note).toBeVisible();
        const box = await note.boundingBox();
        expect(box).not.toBeNull();

        await page.keyboard.down('Shift');
        await expect(page.locator('body')).toHaveClass(/velocity-view/);
        await page.mouse.move(box.x + box.width / 2, box.y + 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.65, { steps: 6 });
        await page.mouse.up();
        await page.keyboard.up('Shift');

        const velocity = await page.evaluate((id) => {
            const track = state.tracks.find(t => t.id === id);
            return track.grid[0][0].velocity;
        }, trackId);
        expect(velocity).toBeLessThan(1);
        expect(velocity).toBeGreaterThanOrEqual(0.15);
    });

    test('should toggle randomizer replace/add mode from the visible button', async ({ page }) => {
        const randomizer = page.locator('.track[data-type-id="drumSet"] .random-controls');
        await expect(randomizer).toBeVisible();

        const replaceButton = randomizer.getByRole('button', { name: 'REP' });
        await expect(replaceButton).toBeVisible();

        await replaceButton.click();
        await expect(randomizer.getByRole('button', { name: 'ADD' })).toBeVisible();
        await expect.poll(async () => page.evaluate(() => state.tracks.find(t => t.typeId === 'drumSet')?.randMode)).toBe('add');

        await randomizer.getByRole('button', { name: 'ADD' }).click();
        await expect(randomizer.getByRole('button', { name: 'REP' })).toBeVisible();
        await expect.poll(async () => page.evaluate(() => state.tracks.find(t => t.typeId === 'drumSet')?.randMode)).toBe('replace');
    });

    test('should expose randomizer style presets and fill probability slider', async ({ page }) => {
        const randomizer = page.locator('.track[data-type-id="drumSet"] .random-controls');
        const styleSelect = randomizer.locator('select[data-control="rand-style"]');
        const fillSlider = randomizer.locator('input[data-control="rand-fill"]');

        await expect(styleSelect.locator('option')).toHaveCount(4);
        const options = await styleSelect.locator('option').evaluateAll(nodes => nodes.map(node => ({ value: node.value, label: node.textContent })));
        expect(options).toEqual([
            { value: 'musical', label: 'Musical' },
            { value: 'arpeggio', label: 'Arpeggio' },
            { value: 'bass', label: 'Bass' },
            { value: 'chaosAcid', label: 'Chaos/Acid' },
        ]);

        await styleSelect.selectOption('bass');
        await fillSlider.fill('0.75');
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            return { style: track.randStyle, fill: track.randFill };
        });
        expect(result).toEqual({ style: 'bass', fill: 0.75 });
    });

    test('should keep the drum randomizer pushed against the right side of the track panel', async ({ page }) => {
        await page.setViewportSize({ width: 1600, height: 720 });

        const result = await page.evaluate(() => {
            const track = document.querySelector('.track[data-type-id="drumSet"]');
            const randomizer = track?.querySelector('.random-controls');
            if (!track || !randomizer) return null;

            const trackBox = track.getBoundingClientRect();
            const randomizerBox = randomizer.getBoundingClientRect();
            return {
                gapToTrackRight: trackBox.right - randomizerBox.right,
                randomizerLeft: randomizerBox.left,
                trackLeft: trackBox.left,
            };
        });

        expect(result).not.toBeNull();
        expect(result.gapToTrackRight).toBeGreaterThanOrEqual(0);
        expect(result.gapToTrackRight).toBeLessThanOrEqual(14);
        expect(result.randomizerLeft).toBeGreaterThan(result.trackLeft);
    });

    test('should highlight piano roll rows while computer keyboard keys are held', async ({ page }) => {
        const drumTrack = page.locator('.track[data-type-id="drumSet"]');
        await expect(drumTrack).toBeVisible();

        await page.keyboard.down('a');
        await expect(drumTrack.locator('.grid-row').first()).toHaveClass(/keyboard-active/);
        await page.keyboard.up('a');
        await expect(drumTrack.locator('.grid-row').first()).not.toHaveClass(/keyboard-active/);

        const synthTrackId = await page.evaluate(() => {
            const index = state.tracks.findIndex(t => t.typeId === 'synthwave');
            if (index < 0) return null;
            state.activeTrackId = index;
            state.tracks[index].minimized = false;
            renderTracks();
            return state.tracks[index].id;
        });
        expect(synthTrackId).not.toBeNull();

        const synthTrack = page.locator(`#track_${synthTrackId}`);
        const mappedRow = await page.evaluate(() => getKeyboardMap().a);
        const synthRow = synthTrack.locator('.grid-row').nth(mappedRow);
        await page.keyboard.down('a');
        await expect(synthRow).toHaveClass(/keyboard-active/);
        await page.keyboard.up('a');
        await expect(synthRow).not.toHaveClass(/keyboard-active/);
    });

    test('should align synth piano roll note markers in one column', async ({ page }) => {
        const layout = await page.evaluate(async () => {
            const index = state.tracks.findIndex(track => track.typeId === 'synthwave');
            if (index < 0) return null;
            state.activeTrackId = index;
            state.tracks[index].minimized = false;
            renderTracks();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const trackEl = document.getElementById(`track_${state.tracks[index].id}`);
            const labels = Array.from(trackEl?.querySelectorAll('.row-label[data-note-kind]') || []);
            const rows = labels.map(label => {
                const marker = label.querySelector('.row-label-note-marker');
                const text = label.querySelector('.row-label-text');
                const markerBox = marker?.getBoundingClientRect();
                const textBox = text?.getBoundingClientRect();
                return {
                    noteKind: label.dataset.noteKind,
                    markerLeft: markerBox?.left ?? null,
                    textLeft: textBox?.left ?? null,
                    text: text?.textContent || '',
                };
            }).filter(row => row.markerLeft !== null && row.textLeft !== null);

            const spread = values => Math.max(...values) - Math.min(...values);
            return {
                count: rows.length,
                noteKinds: [...new Set(rows.map(row => row.noteKind))],
                markerSpread: spread(rows.map(row => row.markerLeft)),
                textSpread: spread(rows.map(row => row.textLeft)),
                rootLabel: rows.find(row => /\d/.test(row.text))?.text || null,
            };
        });

        expect(layout).not.toBeNull();
        expect(layout.count).toBeGreaterThan(8);
        expect(layout.noteKinds).toEqual(expect.arrayContaining(['natural', 'sharp']));
        expect(layout.markerSpread).toBeLessThanOrEqual(1);
        expect(layout.textSpread).toBeLessThanOrEqual(1);
        expect(layout.rootLabel).toMatch(/\d/);
    });

    test('should keep sampler keyboard playable after focusing the pitch slider', async ({ page }) => {
        const drumTrack = page.locator('.track[data-type-id="drumSet"]');
        await expect(drumTrack).toBeVisible();

        const pitchSlider = drumTrack.locator('input[type="range"][data-control="samplerPitch"]');
        await expect(pitchSlider).toBeVisible();
        await pitchSlider.focus();
        await expect(pitchSlider).toBeFocused();
        await pitchSlider.press('ArrowRight');
        await expect(pitchSlider).toBeFocused();

        const firstRow = drumTrack.locator('.grid-row').first();
        await page.keyboard.down('a');
        await expect(firstRow).toHaveClass(/keyboard-active/);
        await page.keyboard.up('a');
        await expect(firstRow).not.toHaveClass(/keyboard-active/);
    });

    test('should add a new FX pedal and expose FX output chaining', async ({ page }) => {
        const initialFxCount = await page.locator('.fx-panel').count();
        expect(initialFxCount).toBe(2);
        const initialFxTypes = await page.locator('.fx-type-select').evaluateAll(selects =>
            selects.map(select => select.value)
        );
        expect(initialFxTypes).toEqual(['delay', 'reverb']);
        await expect(page.locator('.add-fx-btn')).toHaveText('+ ADD FX PEDAL');

        await page.click('.add-fx-btn');

        const expectedFxCount = initialFxCount + 1;
        await expect(page.locator('.fx-panel')).toHaveCount(expectedFxCount);
        await expect(page.locator('.fx-panel .fx-panel-header .audio-in')).toHaveCount(expectedFxCount);
        await expect(page.locator('.fx-panel .fx-panel-header .audio-out')).toHaveCount(expectedFxCount);

        const visibleJacks = await page.evaluate(() => {
            return [...document.querySelectorAll('.fx-panel')].map(panel => {
                const header = panel.querySelector('.fx-panel-header');
                const input = panel.querySelector('.audio-in');
                const output = panel.querySelector('.audio-out');
                const headerBox = header?.getBoundingClientRect();
                const inputBox = input?.getBoundingClientRect();
                const outputBox = output?.getBoundingClientRect();
                if (!headerBox || !inputBox || !outputBox) return false;
                return inputBox.width >= 8 &&
                    outputBox.width >= 8 &&
                    inputBox.left >= headerBox.left &&
                    outputBox.right <= headerBox.right + 1;
            });
        });
        expect(visibleJacks).toEqual(Array(expectedFxCount).fill(true));

        const routeResult = await page.evaluate(() => {
            const first = state.fxUnits[0];
            const second = state.fxUnits[1];
            if (!first || !second) return null;
            connectFxOutput(first, second.id);
            doUpdateFixedCables();
            return {
                route: first.audioRoute,
                target: second.id,
                cableCount: document.querySelectorAll('.fixed-cable').length,
                connectedInputs: document.querySelectorAll('.audio-in.mod-port-connected').length,
            };
        });

        expect(routeResult).not.toBeNull();
        expect(routeResult.route).toBe(routeResult.target);
        expect(routeResult.cableCount).toBeGreaterThan(0);
        expect(routeResult.connectedInputs).toBeGreaterThan(0);
    });

    test('should minimize and restore FX pedals from the arrow button', async ({ page }) => {
        const firstPanel = page.locator('.fx-panel').first();
        const minButton = firstPanel.locator('.track-min-btn');

        await expect(firstPanel.locator('.fx-controls')).toBeVisible();
        const expandedBox = await firstPanel.boundingBox();
        expect(expandedBox).not.toBeNull();

        await minButton.click();

        await expect(firstPanel.locator('.fx-controls')).toHaveCount(0);
        await expect(minButton).toHaveClass(/is-minimized/);
        await expect(minButton).toHaveAttribute('aria-label', 'Restore FX pedal');
        const minimizedBox = await firstPanel.boundingBox();
        expect(minimizedBox).not.toBeNull();
        expect(minimizedBox.height).toBeLessThan(expandedBox.height);

        const minimizedState = await page.evaluate(() => state.fxUnits[0].minimized);
        expect(minimizedState).toBe(true);

        await minButton.click();

        await expect(firstPanel.locator('.fx-controls')).toBeVisible();
        await expect(minButton).not.toHaveClass(/is-minimized/);
        await expect(minButton).toHaveAttribute('aria-label', 'Minimize FX pedal');
        const restoredState = await page.evaluate(() => state.fxUnits[0].minimized);
        expect(restoredState).toBe(false);
    });

    test('should render larger mixer strips with selected state and default half gain', async ({ page }) => {
        const firstStrip = page.locator('#mixer-strip-container .mixer-strip').first();
        await expect(firstStrip).toBeVisible();
        await expect(firstStrip).toHaveClass(/selected/);
        await expect(firstStrip.locator('.mixer-meter-fill')).toHaveCount(1);

        const sliderValue = await firstStrip.locator('input[type="range"]').inputValue();
        expect(sliderValue).toBe('0.75');

        const stripBox = await firstStrip.boundingBox();
        expect(stripBox).not.toBeNull();
        expect(stripBox.width).toBeGreaterThanOrEqual(16);
        expect(stripBox.height).toBeGreaterThanOrEqual(44);

        const secondStrip = page.locator('#mixer-strip-container .mixer-strip').nth(1);
        await secondStrip.click();
        await expect(secondStrip).toHaveClass(/selected/);
        await expect(firstStrip).not.toHaveClass(/selected/);
    });

    test('should stack master analyzer under the master meter area', async ({ page }) => {
        await page.setViewportSize({ width: 1920, height: 900 });
        await page.goto('/VeggieLoops.html', { waitUntil: 'load' });

        const stack = page.locator('.master-monitor-stack');
        await expect(stack).toBeVisible();
        await expect(stack.locator('#osc-canvas')).toBeVisible();
        await expect(stack.locator('#spec-canvas')).toBeVisible();
        await expect(stack.locator('#master-meter')).toBeVisible();
        await expect(stack.locator('.master-meter-label')).toHaveText('MASTER OUT');

        const stackBox = await stack.boundingBox();
        const mixerBox = await page.locator('#mixer-strip-container').boundingBox();
        const headerBox = await page.locator('header').boundingBox();
        const monitorBox = await page.locator('.header-monitor-area').boundingBox();
        expect(stackBox).not.toBeNull();
        expect(mixerBox).not.toBeNull();
        expect(headerBox).not.toBeNull();
        expect(monitorBox).not.toBeNull();
        expect(stackBox.height).toBeLessThanOrEqual(mixerBox.height + 8);
        expect(mixerBox.height).toBeLessThanOrEqual(64);
        expect(headerBox.height).toBeLessThanOrEqual(70);
        expect(monitorBox.y + monitorBox.height).toBeLessThanOrEqual(headerBox.y + headerBox.height);
    });

    test('should stop hanging scheduled notes when transport stops', async ({ page }) => {
        const playBtn = page.locator('#play-btn');
        await playBtn.click();

        const notesBeforeStop = await page.evaluate(() => {
            const track = state.tracks.find(t => instrumentTypes[t.typeId]?.type === 'synth');
            if (!track) return 0;
            noteOn(track, 0, audioCtx.currentTime + 0.5, null, true);
            return state.activeNotes.size;
        });

        expect(notesBeforeStop).toBeGreaterThan(0);

        await playBtn.click();
        await expect(playBtn).toHaveText('PLAY');

        const notesAfterStop = await page.evaluate(() => state.activeNotes.size);
        expect(notesAfterStop).toBe(0);
    });

    test('should keep the track minimize button anchored while toggling', async ({ page }) => {
        const button = page.locator('.track').first().locator('.track-min-btn');
        const expandedBox = await button.boundingBox();
        expect(expandedBox).not.toBeNull();

        await button.click();
        const minimizedBox = await button.boundingBox();
        expect(minimizedBox).not.toBeNull();

        await button.click();
        const restoredBox = await button.boundingBox();
        expect(restoredBox).not.toBeNull();

        expect(Math.abs(minimizedBox.x - expandedBox.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(minimizedBox.y - expandedBox.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(restoredBox.x - expandedBox.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(restoredBox.y - expandedBox.y)).toBeLessThanOrEqual(1);
    });

    test('should redraw cables when an instrument is minimized or restored', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const drawer = state.drawers[0];
            const track = state.tracks[0];
            if (!drawer || !track) return null;

            connectDrawerPatch(drawer, track.id);
            renderDrawers();
            renderTracks();
            doUpdateFixedCables();
            const expandedPath = document.querySelector('.fixed-cable')?.getAttribute('d') || '';

            track.minimized = true;
            renderTracks();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const minimizedPath = document.querySelector('.fixed-cable')?.getAttribute('d') || '';

            track.minimized = false;
            renderTracks();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const restoredPath = document.querySelector('.fixed-cable')?.getAttribute('d') || '';

            disconnectDrawerPatch(drawer);
            renderDrawers();
            renderTracks();

            return { expandedPath, minimizedPath, restoredPath };
        });

        expect(result).not.toBeNull();
        expect(result.expandedPath).toBeTruthy();
        expect(result.minimizedPath).toBeTruthy();
        expect(result.restoredPath).toBeTruthy();
        expect(result.minimizedPath).not.toBe(result.expandedPath);
        expect(result.restoredPath).not.toBe(result.minimizedPath);
    });

    test('should keep MIDI hub visible and active in track headers across minimized state', async ({ page }) => {
        const result = await page.evaluate(() => {
            const source = state.tracks[0];
            const target = state.tracks[1];
            if (!source || !target) return null;

            source.minimized = false;
            target.minimized = false;
            renderTracks();
            const expandedSourceHub = document.querySelector(`#track_${source.id} .track-header .midi-hub`);
            const expandedTargetHub = document.querySelector(`#track_${target.id} .track-header .midi-hub`);

            source.midiDoublingTargetId = target.id;
            source.minimized = true;
            target.minimized = true;
            renderTracks();
            doUpdateFixedCables();

            const sourceHub = document.querySelector(`#track_${source.id} .track-header > .midi-hub`);
            const targetHub = document.querySelector(`#track_${target.id} .track-header > .midi-hub`);
            const sourceOut = document.querySelector(`#track_${source.id} .midi-out.active`);
            const targetIn = document.querySelector(`#track_${target.id} .midi-in.active`);

            const output = {
                expandedSourceHasHub: !!expandedSourceHub,
                expandedTargetHasHub: !!expandedTargetHub,
                sourceHasHub: !!sourceHub,
                targetHasHub: !!targetHub,
                sourceOutActive: !!sourceOut,
                targetInActive: !!targetIn,
                cableCount: document.querySelectorAll('.fixed-cable').length,
            };

            source.midiDoublingTargetId = null;
            source.minimized = false;
            target.minimized = false;
            renderTracks();
            doUpdateFixedCables();
            return output;
        });

        expect(result).not.toBeNull();
        expect(result.expandedSourceHasHub).toBe(true);
        expect(result.expandedTargetHasHub).toBe(true);
        expect(result.sourceHasHub).toBe(true);
        expect(result.targetHasHub).toBe(true);
        expect(result.sourceOutActive).toBe(true);
        expect(result.targetInActive).toBe(true);
        expect(result.cableCount).toBeGreaterThan(0);
    });

    test('should toggle playback state', async ({ page }) => {
        const playBtn = page.locator('#play-btn');

        // Initial state should be PLAY
        await expect(playBtn).toHaveText('PLAY');
        await expect(playBtn).not.toHaveClass(/active/);

        // Click to play
        await playBtn.click();
        await expect(playBtn).toHaveText('STOP');
        await expect(playBtn).toHaveClass(/active/);

        // Click to stop
        await playBtn.click();
        await expect(playBtn).toHaveText('PLAY');
        await expect(playBtn).not.toHaveClass(/active/);
    });

    test('should display the current glide time on the glide button', async ({ page }) => {
        const synthTrack = page.locator('.track[data-type-id="synthwave"]');
        await expect(synthTrack).toBeVisible();
        const restoreButton = synthTrack.locator('.track-min-btn[aria-label="Restore track"]');
        if (await restoreButton.count()) await restoreButton.click();

        const glideButton = synthTrack.locator('[data-control="glide-toggle"]');
        const glideValue = glideButton.locator('.glide-time-display');
        const glideSlider = synthTrack.locator('input[data-control="track-glide-time"]');

        await expect(glideButton).toContainText('GLIDE');
        await expect(glideValue).toHaveText('100ms');
        await expect(glideButton).toHaveAttribute('aria-label', 'Glide 100ms');

        await glideSlider.evaluate(slider => {
            slider.value = '0.24';
            slider.dispatchEvent(new Event('input', { bubbles: true }));
        });

        await expect(glideValue).toHaveText('240ms');
        await expect(glideButton).toHaveAttribute('aria-label', 'Glide 240ms');
        await expect(glideButton).toHaveAttribute('aria-pressed', 'true');

        const stateResult = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'synthwave');
            return {
                glide: track.glide,
                glideTime: track.glideTime,
            };
        });
        expect(stateResult).toEqual({ glide: true, glideTime: 0.24 });
    });

    test('should expose melodic arpeggiator controls', async ({ page }) => {
        const synthTrack = page.locator('.track[data-type-id="synthwave"]');
        await expect(synthTrack).toBeVisible();
        const restoreButton = synthTrack.locator('.track-min-btn[aria-label="Restore track"]');
        if (await restoreButton.count()) await restoreButton.click();

        const arpButton = synthTrack.locator('[data-control="arp-toggle"]');
        const latchButton = synthTrack.locator('[data-control="arp-latch"]');
        const rateSelect = synthTrack.locator('select[data-control="arp-rate"]');
        const directionSelect = synthTrack.locator('select[data-control="arp-direction"]');

        await expect(arpButton).toHaveText('ARP');
        await expect(latchButton).toHaveText('LATCH');
        await expect(rateSelect).toHaveValue('12');
        await expect(directionSelect).toHaveValue('up');
        await expect(arpButton).toHaveAttribute('data-tooltip-title', 'Arpeggiator On/Off');
        await expect(latchButton).toHaveAttribute('data-tooltip-title', 'ARP Latch');
        await expect(rateSelect).toHaveAttribute('data-tooltip-title', 'ARP Rate');
        await expect(directionSelect).toHaveAttribute('data-tooltip-title', 'ARP Direction');

        const directionOptions = await directionSelect.locator('option').evaluateAll(options =>
            options.map(option => ({ value: option.value, label: option.textContent }))
        );
        expect(directionOptions).toEqual([
            { value: 'up', label: 'UP' },
            { value: 'down', label: 'DOWN' },
            { value: 'updown', label: 'UP DN' },
            { value: 'downup', label: 'DN UP' },
            { value: 'random', label: 'RANDOM' },
        ]);

        await arpButton.click();
        await expect(arpButton).toHaveClass(/active/);

        await latchButton.click();
        await expect(latchButton).toHaveClass(/active/);

        await rateSelect.selectOption('6');
        await expect(rateSelect).toHaveValue('6');

        await directionSelect.selectOption('downup');
        await expect(directionSelect).toHaveValue('downup');

        await directionSelect.selectOption('random');
        await expect(directionSelect).toHaveValue('random');
    });

    test('should expose tooltips on detailed instrument controls', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const synthTrack = state.tracks.find(track => track.typeId === 'synthwave')
                || state.tracks.find(track => instrumentTypes[track.typeId]?.type === 'synth');
            if (!synthTrack) return null;
            synthTrack.minimized = false;
            renderTracks();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const synthEl = document.getElementById(`track_${synthTrack.id}`);
            const drumTrack = state.tracks.find(track => track.typeId === 'drumSet');
            const drumEl = drumTrack ? document.getElementById(`track_${drumTrack.id}`) : null;
            const read = (root, selector, nearest = false) => {
                const el = root?.querySelector(selector);
                const target = nearest ? el?.closest('[data-tooltip]') : el;
                return {
                    found: !!el,
                    title: target?.getAttribute('data-tooltip-title') || '',
                    text: target?.getAttribute('data-tooltip') || '',
                };
            };

            return {
                adsrAttack: read(synthEl, '.knob-wrap[data-adsr-key="a"]'),
                adsrDecay: read(synthEl, '.knob-wrap[data-adsr-key="d"]'),
                adsrSustain: read(synthEl, '.knob-wrap[data-adsr-key="s"]'),
                adsrRelease: read(synthEl, '.knob-wrap[data-adsr-key="r"]'),
                arpToggle: read(synthEl, '[data-control="arp-toggle"]'),
                arpLatch: read(synthEl, '[data-control="arp-latch"]'),
                arpRate: read(synthEl, '[data-control="arp-rate"]'),
                arpDirection: read(synthEl, '[data-control="arp-direction"]'),
                glideTime: read(synthEl, '[data-control="track-glide-time"]'),
                filterType: read(synthEl, '.xy-group select'),
                addModulator: read(document, '.add-drawer-btn'),
                samplerBank: read(drumEl, '.sampler-bank-toggle'),
                samplerPitch: read(drumEl, '[data-control="samplerPitch"]', true),
                samplerGate: read(drumEl, '[data-sampler-mode="gate"]'),
                samplerPad: read(drumEl, '.mpc-pad[role="button"]'),
                samplerWaveform: read(drumEl, '.sampler-canvas'),
            };
        });

        expect(result).not.toBeNull();
        expect(result.adsrAttack).toEqual(expect.objectContaining({ found: true, title: 'Attack (A)' }));
        expect(result.adsrDecay).toEqual(expect.objectContaining({ found: true, title: 'Decay (D)' }));
        expect(result.adsrSustain).toEqual(expect.objectContaining({ found: true, title: 'Sustain (S)' }));
        expect(result.adsrRelease).toEqual(expect.objectContaining({ found: true, title: 'Release (R)' }));
        expect(result.arpToggle).toEqual(expect.objectContaining({ found: true, title: 'Arpeggiator On/Off' }));
        expect(result.arpLatch).toEqual(expect.objectContaining({ found: true, title: 'ARP Latch' }));
        expect(result.arpRate).toEqual(expect.objectContaining({ found: true, title: 'ARP Rate' }));
        expect(result.arpDirection).toEqual(expect.objectContaining({ found: true, title: 'ARP Direction' }));
        expect(result.glideTime).toEqual(expect.objectContaining({ found: true, title: 'Glide Time' }));
        expect(result.filterType).toEqual(expect.objectContaining({ found: true, title: 'Filter Type' }));
        expect(result.addModulator).toEqual(expect.objectContaining({ found: true, title: 'Add Modulator' }));
        expect(result.samplerBank).toEqual(expect.objectContaining({ found: true, title: 'Sampler Bank' }));
        expect(result.samplerPitch).toEqual(expect.objectContaining({ found: true, title: 'PITCH Control' }));
        expect(result.samplerGate).toEqual(expect.objectContaining({ found: true, title: 'GATE Mode' }));
        expect(result.samplerPad).toEqual(expect.objectContaining({ found: true, title: 'PAD 01' }));
        expect(result.samplerWaveform).toEqual(expect.objectContaining({ found: true, title: 'Sample Waveform' }));
        expect(result.arpLatch.text).toContain('note pool');
        expect(result.adsrSustain.text).toContain('decay endpoint');
    });

    test('should route melodic sequencer notes through the arpeggiator when enabled', async ({ page }) => {
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'synthwave');
            if (!track) return null;

            panic();
            track.grid.forEach(row => row.fill(false));
            track.arp = {
                ...track.arp,
                enabled: true,
                latch: false,
                subdivision: 24,
                direction: 'up',
                heldNotes: [],
                currentIdx: 0,
                lastStep: -1,
                goingUp: true,
            };
            track.grid[0][0] = { on: true, length: 1 };
            track.grid[1][0] = { on: true, length: 1 };

            const originalNoteOn = noteOn;
            const calls = [];
            noteOn = function patchedNoteOn(targetTrack, rowIdx, time, stepData, ...rest) {
                if (targetTrack.id === track.id) calls.push({ rowIdx, isArp: !!stepData?.arp });
                return originalNoteOn(targetTrack, rowIdx, time, stepData, ...rest);
            };
            scheduleNote(0, audioCtx.currentTime + 0.05);
            noteOn = originalNoteOn;

            const heldNotes = [...track.arp.heldNotes].sort((a, b) => a - b);
            panic();

            return { heldNotes, calls };
        });

        expect(result).not.toBeNull();
        expect(result.heldNotes).toEqual([0, 1]);
        expect(result.calls).toHaveLength(1);
        expect(result.calls[0].isArp).toBe(true);
    });

    test('should randomly choose an arpeggiator note from the active note pool', async ({ page }) => {
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'synthwave');
            if (!track) return null;

            panic();
            track.grid.forEach(row => row.fill(false));
            track.arp = {
                ...track.arp,
                enabled: true,
                latch: false,
                subdivision: 24,
                direction: 'random',
                heldNotes: [],
                currentIdx: 0,
                lastStep: -1,
                goingUp: true,
            };
            track.grid[0][0] = { on: true, length: 1 };
            track.grid[1][0] = { on: true, length: 1 };
            track.grid[2][0] = { on: true, length: 1 };

            const originalRandom = Math.random;
            const originalNoteOn = noteOn;
            const calls = [];

            try {
                Math.random = () => 0.7;
                noteOn = function patchedNoteOn(targetTrack, rowIdx, time, stepData, ...rest) {
                    if (targetTrack.id === track.id) calls.push({ rowIdx, isArp: !!stepData?.arp });
                    return originalNoteOn(targetTrack, rowIdx, time, stepData, ...rest);
                };
                scheduleNote(0, audioCtx.currentTime + 0.05);
            } finally {
                noteOn = originalNoteOn;
                Math.random = originalRandom;
                panic();
            }

            return { calls, currentIdx: track.arp.currentIdx };
        });

        expect(result).not.toBeNull();
        expect(result.currentIdx).toBe(2);
        expect(result.calls).toEqual([{ rowIdx: 0, isArp: true }]);
    });

    test('should drag the left side of a piano roll note from beat 2 back to beat 1', async ({ page }) => {
        const trackId = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'synthwave');
            if (!track) return null;
            track.minimized = false;
            track.grid.forEach(row => row.fill(false));
            track.subdiv = 4;
            renderTracks();
            track.grid[0][4] = { on: true, length: 1 };
            updateTrackGrid(track);
            return track.id;
        });
        expect(trackId).not.toBeNull();

        const note = page.locator(`#track_${trackId} .grid-row`).first().locator('.step[data-step="4"] .step-inner');
        await expect(note).toBeVisible();
        await note.scrollIntoViewIfNeeded();
        const box = await note.boundingBox();
        expect(box).not.toBeNull();

        const cellWidth = box.width;
        const dragStartX = box.x + 2;
        await page.mouse.move(dragStartX, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(dragStartX - (cellWidth * 4), box.y + box.height / 2, { steps: 8 });
        await page.mouse.up();

        const result = await page.evaluate((id) => {
            const track = state.tracks.find(t => t.id === id);
            return {
                oldCell: track.grid[0][4],
                newCell: track.grid[0][0],
            };
        }, trackId);

        expect(result.oldCell.on).toBe(false);
        expect(result.newCell.on).toBe(true);
        expect(result.newCell.length).toBe(5);
    });

    test('should release drawn piano roll synth notes instead of holding forever', async ({ page }) => {
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'synthwave');
            if (!track) return null;

            const rowIdx = Math.floor(track.grid.length / 2);
            const stepData = { on: true, length: 0.25 };
            track.grid[rowIdx][0] = stepData;

            const before = state.activeNotes.size;
            const voice = noteOn(track, rowIdx, audioCtx.currentTime, stepData);
            const matchingHeldVoices = Array.from(state.activeNotes.values()).filter(activeVoice => (
                activeVoice.track.id === track.id && activeVoice.rowIdx === rowIdx
            )).length;

            return {
                before,
                voiceCreated: !!voice,
                matchingHeldVoices,
                after: state.activeNotes.size
            };
        });

        expect(result).not.toBeNull();
        expect(result.voiceCreated).toBe(true);
        expect(result.matchingHeldVoices).toBe(0);
        expect(result.after).toBe(result.before);
    });

    test('should keep one beat counter pip active during playback', async ({ page }) => {
        const playBtn = page.locator('#play-btn');

        await expect(page.locator('.beat-pip.active')).toHaveCount(1);
        await playBtn.click();
        await page.waitForTimeout(500);
        await expect(page.locator('.beat-pip.active')).toHaveCount(1);
        await playBtn.click();
    });

    test('should change BPM', async ({ page }) => {
        const bpmInput = page.locator('#bpm-input');

        // Default BPM is 120
        await expect(bpmInput).toHaveValue('120');

        // Change BPM
        await bpmInput.fill('140');
        await expect(bpmInput).toHaveValue('140');
    });

    test('should toggle help modal', async ({ page }) => {
        const helpModal = page.locator('#help-modal');
        const helpBtn = page.locator('.help-btn');

        // Initially hidden
        await expect(helpModal).toBeHidden();

        // Click help button
        await helpBtn.click();
        await expect(helpModal).toBeVisible();
        await expect(helpModal.locator('.help-keyboard-title')).toHaveText('Computer Keys Play Target Instrument');
        await expect(helpModal.locator('.help-keyboard-layout')).toBeVisible();
        const keyLabels = await helpModal.locator('.help-key').evaluateAll(nodes =>
            nodes.map(node => node.textContent.trim())
        );
        expect(keyLabels).toEqual(['W', 'E', 'T', 'Y', 'U', 'O', 'P', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';']);

        // Close modal
        await page.click('.modal-content button'); // "GOT IT" button
        await expect(helpModal).toBeHidden();
    });

    test('should draw on modulation drawer canvas without crashing', async ({ page }) => {
        const firstCanvas = page.locator('.drawer-canvas').first();
        await expect(firstCanvas).toBeVisible();

        // Perform a simulated mouse drag on the canvas
        const box = await firstCanvas.boundingBox();
        if (box) {
            await page.mouse.move(box.x + 10, box.y + 10);
            await page.mouse.down();
            await page.mouse.move(box.x + box.width - 10, box.y + box.height - 10, { steps: 5 });
            await page.mouse.up();
        }

        // Just ensure the page hasn't crashed and the canvas is still there
        await expect(firstCanvas).toBeVisible();
    });

    test('should keep drawer output jack visible when drawer panel is narrow', async ({ page }) => {
        await page.evaluate(() => {
            const sidebar = document.getElementById('drawers-container');
            sidebar.style.width = '96px';
            sidebar.style.minWidth = '96px';
            sidebar.style.maxWidth = '96px';
            renderDrawers();
        });

        const panel = page.locator('.drawer-panel').first();
        const outputJack = panel.locator('.patch-point.mod-out').first();
        await expect(outputJack).toBeVisible();
        await expect(panel.locator('.panel-header')).not.toContainText('DRAWER 1');
        await page.waitForFunction(() => {
            const canvas = document.querySelector('.drawer-canvas');
            return canvas && canvas.width > 0 && canvas.height > 0;
        });

        const panelBox = await panel.boundingBox();
        const jackBox = await outputJack.boundingBox();
        expect(panelBox).not.toBeNull();
        expect(jackBox).not.toBeNull();
        expect(jackBox.x).toBeGreaterThanOrEqual(panelBox.x - 0.5);
        expect(jackBox.x + jackBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 0.5);

        const titleCall = await page.evaluate(() => {
            const canvas = document.querySelector('.drawer-canvas');
            const drawer = state.drawers[0];
            const calls = [];
            const originalFillText = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function patchedFillText(text, x, y, maxWidth) {
                if (this.canvas === canvas) {
                    calls.push({ text: String(text), x, y, maxWidth, width: this.canvas.width });
                }
                return originalFillText.apply(this, arguments);
            };
            drawDrawer(canvas, drawer);
            CanvasRenderingContext2D.prototype.fillText = originalFillText;
            return calls.find(call => call.text === 'Drawer 1') || null;
        });

        expect(titleCall).not.toBeNull();
        expect(Math.abs(titleCall.x - titleCall.width / 2)).toBeLessThanOrEqual(1);
        expect(titleCall.y).toBeLessThanOrEqual(12);
    });

    test('should render knob and slider labels in neutral grey', async ({ page }) => {
        const result = await page.evaluate(() => {
            const swatch = document.createElement('span');
            swatch.style.color = 'var(--control-label)';
            document.body.appendChild(swatch);
            const expected = getComputedStyle(swatch).color;
            swatch.remove();

            const findByText = (selector, textOptions) => {
                const wanted = new Set(textOptions);
                return Array.from(document.querySelectorAll(selector)).find(el => wanted.has(el.textContent.trim()));
            };
            const samplerPitchSlider = document.querySelector('[data-control="samplerPitch"]');
            const probes = {
                trackSlider: findByText('.slider-group .label', ['VOL', 'PAN', 'LOOP']),
                adsrKnob: document.querySelector('.knob-label-adsr'),
                randomSlider: findByText('.random-controls .label', ['DENS', 'SPRD', 'LEN', 'JITR', 'GLIS']),
                drawerSlider: findByText('.drawer-panel span', ['RATE', 'DEPTH']),
                samplerSlider: samplerPitchSlider ? samplerPitchSlider.previousElementSibling : null,
                samplerPad: document.querySelector('.sampler-pad-label'),
                drumVariantSelect: document.querySelector('select[aria-label^="Drum variant"]'),
            };

            const missing = Object.entries(probes).filter(([, el]) => !el).map(([key]) => key);
            const colors = Object.fromEntries(
                Object.entries(probes)
                    .filter(([, el]) => !!el)
                    .map(([key, el]) => [key, getComputedStyle(el).color])
            );

            return { expected, colors, missing };
        });

        expect(result.missing).toEqual([]);
        expect(Object.values(result.colors)).toEqual(Object.values(result.colors).map(() => result.expected));
    });

    test('should keep ADSR graph gestures logically linked', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const synthwaveIndex = state.tracks.findIndex(track => track.typeId === 'synthwave');
            const index = synthwaveIndex >= 0
                ? synthwaveIndex
                : state.tracks.findIndex(track => instrumentTypes[track.typeId]?.type === 'synth' && track.adsr);
            const track = state.tracks[index];
            if (!track) return null;

            state.activeTrackId = index;
            track.minimized = false;
            track.subdiv = 1;
            track.adsr = { a: 0.05, d: 0.1, s: 0.25, r: 0.2 };
            renderTracks();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const canvas = document.getElementById(`adsr_${track.id}`);
            if (!canvas) return null;
            drawADSR(canvas, track.adsr, track, true);

            const rect = canvas.getBoundingClientRect();
            const clientXForBeat = (geometry, beat) => rect.left + geometry.beatToPx(beat);
            const clientYForSustain = (geometry, sustain) => rect.top + getADSRYFromSustain(sustain, geometry);
            const firstGeometry = getADSRGraphGeometry(canvas, track.adsr, track);
            const shortLinearX = (0.05 / firstGeometry.maxBeats) * firstGeometry.w;
            const shortLogX = firstGeometry.beatToPx(0.05);

            setADSRFromGraphPoint(canvas, track, 'a', clientXForBeat(firstGeometry, 0.18), rect.top + firstGeometry.bottomY);
            const afterAttack = { ...track.adsr };

            const secondGeometry = getADSRGraphGeometry(canvas, track.adsr, track);
            setADSRFromGraphPoint(canvas, track, 'd', clientXForBeat(secondGeometry, 0.34), clientYForSustain(secondGeometry, 0.8));
            const afterDecay = { ...track.adsr };

            const thirdGeometry = getADSRGraphGeometry(canvas, track.adsr, track);
            setADSRFromGraphPoint(canvas, track, 's', rect.left + thirdGeometry.w * 0.08, clientYForSustain(thirdGeometry, 0.45));
            const afterSustain = { ...track.adsr };
            const handles = getADSRHandlePoints(canvas, track);
            const decayHandle = handles.find(handle => handle.key === 'd');
            const sustainHandle = handles.find(handle => handle.key === 's');

            track.subdiv = 4;
            track.adsr = { a: 0.1, d: 0.1, s: 0.5, r: 0.05 };
            const pushGeometry = getADSRGraphGeometry(canvas, track.adsr, track);
            setADSRFromGraphPoint(canvas, track, 'a', clientXForBeat(pushGeometry, 0.5), rect.top + pushGeometry.bottomY);
            const afterPush = { ...track.adsr, gateBeats: getADSRGateBeats(track) };

            const softened = getADSREnvelopeSeconds({ a: 0, d: 0, s: 0.5, r: 0 }, 0.5);

            return {
                shortLinearX,
                shortLogX,
                afterAttack,
                afterDecay,
                afterSustain,
                handleDelta: {
                    x: Math.abs(decayHandle.x - sustainHandle.x),
                    y: Math.abs(decayHandle.y - sustainHandle.y),
                },
                afterPush,
                softened,
            };
        });

        expect(result).not.toBeNull();
        expect(result.shortLogX).toBeGreaterThan(result.shortLinearX * 2);
        expect(result.afterAttack.a).toBeGreaterThan(0.16);
        expect(result.afterAttack.s).toBeCloseTo(0.25, 2);
        expect(result.afterAttack.d).toBeCloseTo(0.1, 2);
        expect(result.afterDecay.d).toBeGreaterThan(0.13);
        expect(result.afterDecay.s).toBeCloseTo(0.8, 1);
        expect(result.afterSustain.d).toBeCloseTo(result.afterDecay.d, 2);
        expect(result.afterSustain.s).toBeCloseTo(0.45, 1);
        expect(result.handleDelta.x).toBeLessThan(0.01);
        expect(result.handleDelta.y).toBeLessThan(0.01);
        expect(result.afterPush.a).toBeGreaterThan(0.45);
        expect(result.afterPush.d).toBeCloseTo(0.1, 2);
        expect(result.afterPush.r).toBeGreaterThan(0.3);
        expect(result.afterPush.a + result.afterPush.d).toBeLessThanOrEqual(result.afterPush.gateBeats + result.afterPush.r + 0.001);
        expect(result.softened.a).toBeGreaterThanOrEqual(0.008);
        expect(result.softened.r).toBeGreaterThanOrEqual(0.008);
        expect(result.softened.s).toBe(0.5);
    });

    test('should center ADSR labels below their modulation inlets', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const track = state.tracks.find(item => item.typeId === 'synthwave')
                || state.tracks.find(item => instrumentTypes[item.typeId]?.type === 'synth' && item.adsr);
            if (!track) return null;
            track.minimized = false;
            renderTracks();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const trackEl = document.getElementById(`track_${track.id}`);
            const moduleRowBox = trackEl?.querySelector('.melodic-module-row')?.getBoundingClientRect() || null;
            const readLayout = (key) => {
                const wrap = document.querySelector(`#track_${track.id} .knob-wrap[data-adsr-key="${key}"]`);
                const port = wrap?.querySelector('.adsr-mod-slot .patch-point');
                const label = wrap?.querySelector('.knob-label-adsr');
                const knob = wrap?.querySelector('.knob');
                const value = wrap?.querySelector('.knob-val');
                if (!wrap || !label || !knob || !value) return null;
                const wrapBox = wrap.getBoundingClientRect();
                const labelBox = label.getBoundingClientRect();
                const knobBox = knob.getBoundingClientRect();
                const valueBox = value.getBoundingClientRect();
                const portBox = port?.getBoundingClientRect() || null;
                const center = box => box.left + box.width / 2;
                return {
                    hasPort: !!port,
                    portId: port?.id || '',
                    portAboveLabel: portBox ? portBox.bottom <= labelBox.top + 1 : false,
                    portLabelGap: portBox ? labelBox.top - portBox.bottom : null,
                    portModuleTopGap: portBox && moduleRowBox ? portBox.top - moduleRowBox.top : null,
                    portLabelCenterDelta: portBox ? Math.abs(center(portBox) - center(labelBox)) : null,
                    labelKnobCenterDelta: Math.abs(center(labelBox) - center(knobBox)),
                    knobValueGap: valueBox.top - knobBox.bottom,
                    valueKnobCenterDelta: Math.abs(center(valueBox) - center(knobBox)),
                    wrapWidth: wrapBox.width,
                    valueBox: {
                        left: valueBox.left,
                        right: valueBox.right,
                        top: valueBox.top,
                        bottom: valueBox.bottom,
                    },
                };
            };

            const layouts = {
                a: readLayout('a'),
                d: readLayout('d'),
                s: readLayout('s'),
                r: readLayout('r'),
            };
            const valueBoxes = Object.values(layouts).map(layout => layout?.valueBox).filter(Boolean);
            let minValueGap = Infinity;
            for (let i = 0; i < valueBoxes.length; i++) {
                for (let j = i + 1; j < valueBoxes.length; j++) {
                    const first = valueBoxes[i];
                    const second = valueBoxes[j];
                    const verticalOverlap = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 0.5;
                    if (!verticalOverlap) continue;
                    const left = first.left <= second.left ? first : second;
                    const right = first.left <= second.left ? second : first;
                    minValueGap = Math.min(minValueGap, right.left - left.right);
                }
            }
            return {
                ...layouts,
                minValueGap: Number.isFinite(minValueGap) ? minValueGap : null,
            };
        });

        expect(result).not.toBeNull();
        expect(result.a.hasPort).toBe(true);
        expect(result.a.portId).toContain('mod_adsr_');
        expect(result.s.hasPort).toBe(false);
        expect(result.r.hasPort).toBe(false);
        expect(result.d.portId).toContain('mod_decay_');
        for (const key of ['a', 'd']) {
            expect(result[key].hasPort).toBe(true);
            expect(result[key].portAboveLabel).toBe(true);
            expect(result[key].portLabelGap).toBeGreaterThanOrEqual(2);
            expect(result[key].portModuleTopGap).toBeGreaterThanOrEqual(1);
            expect(result[key].portLabelCenterDelta).toBeLessThanOrEqual(1);
            expect(result[key].labelKnobCenterDelta).toBeLessThanOrEqual(1);
        }
        for (const key of ['a', 'd', 's', 'r']) {
            expect(result[key].wrapWidth).toBeGreaterThanOrEqual(37);
            expect(result[key].knobValueGap).toBeGreaterThanOrEqual(0);
            expect(result[key].valueKnobCenterDelta).toBeLessThanOrEqual(1);
        }
        expect(result.minValueGap).toBeGreaterThanOrEqual(4);
    });

    test('should draw sampler waveform preview', async ({ page }) => {
        const samplerCanvas = page.locator('.sampler-canvas');
        await expect(samplerCanvas).toBeVisible();

        await expect.poll(async () => {
            return samplerCanvas.evaluate((canvas) => {
                const ctx = canvas.getContext('2d');
                const image = ctx.getImageData(0, 0, Math.max(1, canvas.width), Math.max(1, canvas.height));
                let brightPixels = 0;
                for (let i = 0; i < image.data.length; i += 4) {
                    const red = image.data[i];
                    const green = image.data[i + 1];
                    const blue = image.data[i + 2];
                    const alpha = image.data[i + 3];
                    if (alpha > 0 && (red > 80 || green > 80 || blue > 80)) brightPixels++;
                }
                return brightPixels;
            });
        }, { timeout: 10000 }).toBeGreaterThan(100);

        const loadedFromSamplesFolder = await page.evaluate(() => {
            return performance.getEntriesByType('resource').some(entry =>
                entry.name.includes('/samples/mcp2000_sounds/Kick-01_bd-short-and-clean.wav')
            );
        });
        expect(loadedFromSamplesFolder).toBe(true);
    });

    test('should cache sampler waveform peaks by buffer and width', async ({ page }) => {
        const result = await page.evaluate(() => {
            const buffer = audioCtx.createBuffer(1, 32, audioCtx.sampleRate);
            buffer.getChannelData(0).set(Array.from({ length: 32 }, (_, i) => (i % 2 === 0 ? -0.5 : 0.75)));

            const first = getSamplerWaveformPeaks(buffer, 16);
            const second = getSamplerWaveformPeaks(buffer, 16);
            const third = getSamplerWaveformPeaks(buffer, 8);

            return {
                sameWidthReusesPeaks: first === second,
                differentWidthHasOwnPeaks: first !== third,
                firstLength: first.length,
                thirdLength: third.length,
                firstPeak: first[0],
            };
        });

        expect(result).toEqual({
            sameWidthReusesPeaks: true,
            differentWidthHasOwnPeaks: true,
            firstLength: 16,
            thirdLength: 8,
            firstPeak: { min: -0.5, max: 0.75 },
        });
    });

    test('should batch dirty step-cell redraws without rebuilding the track', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            if (!track) return null;
            const trackEl = document.getElementById(`track_${track.id}`);
            const originalTrackEl = trackEl;

            track.grid[0][0] = { on: true, length: 1 };
            markTrackCellDirty(track, 0, 0);
            scheduleTrackGridUpdate(track);
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

            const cell = track.gridCells[0][0];
            return {
                sameTrackElement: originalTrackEl === document.getElementById(`track_${track.id}`),
                hasInner: !!cell.querySelector('.step-inner'),
                dirtyCellsEmpty: !track._dirtyGridCells || track._dirtyGridCells.size === 0,
            };
        });

        expect(result).toEqual({
            sameTrackElement: true,
            hasInner: true,
            dirtyCellsEmpty: true,
        });
    });

    test('should use official track controls for sampler gain and pan', async ({ page }) => {
        const drumTrack = page.locator('.track[data-type-id="drumSet"]');
        await expect(drumTrack.locator('.sampler-canvas')).toBeVisible();

        await expect(drumTrack.getByText('PITCH')).toBeVisible();
        await expect(drumTrack.getByText('GAIN')).toHaveCount(0);
        await expect(drumTrack.getByText('PAN')).toHaveCount(1);

        const panGroup = drumTrack.locator('.slider-group').filter({ hasText: 'PAN' });
        await expect(panGroup).toHaveCount(1);
        await expect(panGroup.locator('input[data-control="track-pan"]')).toBeVisible();
    });

    test('should load Bank B sampler files from the samples folder', async ({ page }) => {
        const bankButton = page.getByRole('button', { name: 'BANK A' }).first();
        await expect(bankButton).toBeVisible();

        const bankBLoad = page.waitForResponse(response =>
            response.url().includes('/samples/mcp2000_sounds/Guitar-01_first.wav') &&
            response.status() === 200
        );

        await bankButton.click();
        await bankBLoad;
    });

    test('should bias drum randomizer toward a basic 4/4 beat', async ({ page }) => {
        const result = await page.evaluate(() => {
            const track = state.tracks.find(t => t.typeId === 'drumSet');
            if (!track) return null;

            track.randStyle = 'musical';
            track.randMode = 'replace';
            track.randDensity = 0.5;
            track.subdiv = 4;
            track.loopMultiplier = 1;

            const originalRandom = Math.random;
            try {
                Math.random = () => 0.1;
                randomizeTrack(track);
            } finally {
                Math.random = originalRandom;
            }

            const rowIndex = (fragment) => instrumentTypes.drumSet.rows.findIndex(row => row.toLowerCase().includes(fragment));
            const isOn = (fragment, step) => {
                const idx = rowIndex(fragment);
                const cell = idx >= 0 ? track.grid[idx][step] : false;
                return !!(typeof cell === 'object' ? cell.on : cell);
            };

            return {
                kick: [0, 8].map(step => isOn('kick', step)),
                snare: [4, 12].map(step => isOn('snare', step)),
                hats: [2, 6, 10, 14].map(step => isOn('hat', step)),
            };
        });

        expect(result).toEqual({
            kick: [true, true],
            snare: [true, true],
            hats: [true, true, true, true],
        });
    });

    test('should save and load scenes', async ({ page }) => {
        const sceneBtns = page.locator('#scene-container button');
        await expect(sceneBtns).toHaveCount(8);

        const firstSceneBtn = sceneBtns.first();

        // Change a track volume to see if it saves/loads
        const firstTrackVol = page.locator('.track').first().locator('input[type="range"]').first();
        await firstTrackVol.fill('0.5'); // Set volume to 0.5

        // Shift+Click first scene button to save
        await page.keyboard.down('Shift');
        await firstSceneBtn.click();
        await page.keyboard.up('Shift');

        // Change volume again to something else
        await firstTrackVol.fill('0.9');

        // Click to load scene
        await firstSceneBtn.click();

        // Expect volume to be back to 0.5
        // We'll read the value back out
        const volVal = await firstTrackVol.inputValue();
        expect(volVal).toBe('0.5');
    });

    test('should test step sequencer interaction', async ({ page }) => {
        // Find the first track's first step
        const firstStep = page.locator('.track').first().locator('.step').first();

        // Verify it doesn't have the active 'step-inner' child initially
        await expect(firstStep.locator('.step-inner')).toHaveCount(0);

        // Click the step
        await firstStep.click();

        // Verify it now has the active 'step-inner' child
        await expect(firstStep.locator('.step-inner')).toHaveCount(1);

        // Click again to turn off
        await firstStep.locator('.step-inner').click();

        // Verify it's gone
        await expect(firstStep.locator('.step-inner')).toHaveCount(0);
    });
});
