# Veggie Loops

Veggie Loops is a browser-based modular music workstation built with vanilla JavaScript and the Web Audio API. It combines instrument tracks, MCP2000-style sampler pads, melodic arpeggiation, MIDI IN/OUT track routing, modulation drawers, FX pedals, and pattern generation in a static web app that can run locally or through GitHub Pages.

The app entry point lives in `VeggieLoops.html`, with static defaults in `VeggieLoops.config.js`, styling in `VeggieLoops.css`, and runtime code in `VeggieLoops.js`. Sampler audio is stored as external WAV files in `samples/mcp2000_sounds/` so the codebase remains easier to search, edit, and deploy.

## Key Features

- **Instrument tracks:** Drum kits, percussion, synth leads, basses, and other Web Audio instruments.
- **MCP2000 sampler:** Pad-based sampler with waveform preview and Bank A/B sample loading from external WAV files.
- **Melodic arpeggiator:** ARP, latch, rate, and direction controls for melodic tracks, including sequencer note-pool support.
- **MIDI IN/OUT routing:** Header-level MIDI ports for doubling or routing note data between tracks.
- **Modulation drawers:** Patchable curve and XY modulation sources for shaping track parameters.
- **FX pedals:** Addable delay, reverb, distortion, chorus, and compressor pedals with audio chaining.
- **Pattern tools:** Musical randomization, scene saving/loading, and piano-roll note editing.

## Scene Chain, loop export, and demo beat

- **Scene Chain:** Shift-click numbered scene slots to save patterns using the same instruments and effects rack. Add saved slots to the chain, set each block's repeat count, and use the arrows to move blocks. Repeats play until the tracks reach a shared downbeat. **Make Unique** copies just that block's scene to a free slot; edit it and Shift-click the new slot to save. **Play Chain** starts from the first block and stops at the end. The current rack is left on the last played scene; use Undo to get back to the pre-play edit. Chains are included in session JSON files.
- **Export Loop WAV:** Stop playback, then render a fixed-length stereo PCM WAV for the current sequenced loop using built-in instruments and samples. Loop export omits the metronome and cuts effects tails at the loop boundary; use **Export** for real-time recording and Line In. **Batch Scenes** still records saved slots in numeric order, independently of Scene Chain.
- **Load Demo Beat:** Confirm to open an editable two-bar example with factory samples, bass, a pluck arpeggio, and delay. Save your current session first if you want a separate copy, or Undo the load to get it back.

## Recording

For a project that travels between browsers, **Shift-click Save Session** on desktop or choose **Project → Save portable session** on mobile. This downloads a larger JSON file with recorded and imported takes as WAV, including takes used in saved scenes. Regular saves keep the original audio format. Both open with Load Session.

- **Mic / Line** opens a desktop audio track. On phones, use **Audio → + Audio**. Select a device or use the default. **Arm Input** checks the signal without sending it to the speakers. Use headphones if you turn on **MON**.
- **REC** starts a microphone or interface take. **Stop** releases the device and places the waveform on the track. Each track holds one take. Playback starts at the first step and repeats after enough whole bars to fit the recording at the current tempo. **Save Session** keeps the audio in the downloaded JSON. Use HTTPS or localhost and allow microphone access.
- **Rec Mix** (mobile **Project → Record live mix**) records the master output until you stop recording or stop playback. It downloads the browser's audio format. **MIDI Rec** captures played notes during playback. **Export Loop WAV** renders a fixed loop from built-in instruments and samples.

Run `node tests/recording-workflow.cjs` with Playwright, Edge, and the app served on port 4399 to check capture and playback with a simulated microphone.

## Mobile Studio

New instrument patterns span two bars. Saved sessions keep their loop lengths. On a melodic track, tap a pitch label to choose a track key and scale. The **Global** settings follow the project. Changing the scale keeps matching pitches. Undo restores any notes outside the new scale.

Use **Vel** and drag vertically on a note to adjust its level. On desktop, hold Shift and drag from the top edge. On **Pads**, tap **Record steps** to start playback and capture quantized hits. Stop the transport to finish.

On phones, **Steps** shows one bar of drum lanes or piano-roll pitches. Tap a cell to toggle it, swipe to scroll, and tap a row label to audition it or change its drum sound. Choose the bar, loop length, and subdivision above the grid. **Paint** draws or erases steps. **Move** drags a note to an empty cell. **Length** stretches it to the right. **Vel** adjusts velocity with a vertical drag. Tap the active tool again to scroll. **Focus** frees up space for the grid.

On desktop, drag a note by its center to move it or click to delete it. Drag a synth note's edge to resize it. Shift-drag the top to change velocity. Drag a Scene Chain block by its title to reorder it, or use the arrow buttons.

Synced modulation rates count cycles per connected track loop. A rate of 2 on a four-bar track plays two cycles over four bars. Unlinked drawers and effects use one bar as the reference. Free mode uses Hz.

**Pads** plays the Drum Set sampler, **Scenes** saves without Shift-click and uses the same Scene Chain, and **Project** adds instruments and offers the demo, session files, and WAV export. The phone view edits the same session as desktop. Use a wider screen for the full rack, mixer, and patching tools.

On desktop, drag saved slots onto **Drop scene** to append a block. The miniature bars show first-bar activity. The pattern generator offers Musical, Arpeggio, Bass, and Chaos/Acid. Use **EUC** to switch to Euclidean rhythms and **FILL** to control the chance of an ending fill for the other styles.

For the cross-layout regression check, serve the app on port 4399 and run `node tests/studio-workflow.cjs` with Playwright and Edge available.

Run `python tests/mobile-workflow.py` with the app served on port 49341 to smoke-test the Android layout in Chromium.

## Current Direction

- Keep the app static, browser-native, and framework-free.
- Keep sampler audio external in `samples/mcp2000_sounds/`.
- Run local QA over HTTP, not `file://`, because browsers restrict local file/sample loading.
- Support local launching through `Open Veggie Loops.bat` and `VeggieLoops.server.js`.
- Support public static deployment through GitHub Pages with `index.html`, `VeggieLoops.html`, `VeggieLoops.config.js`, `VeggieLoops.css`, `VeggieLoops.js`, `.nojekyll`, and the `samples/` folder.

## Local Development

Recommended local launch:

```bat
Open Veggie Loops.bat
```

Manual local server:

```powershell
node VeggieLoops.server.js
```

Then open:

```text
http://127.0.0.1:4399/VeggieLoops.html
```

## Testing

With Node.js and Microsoft Edge installed, run `npm ci` inside `tests` once to install the test dependencies.

Run the Playwright regression suite from the repo root:

```powershell
cd tests
node run-tests.js
```

The tests serve the app over local HTTP and cover core UI, sampler loading, MIDI routing, arpeggiator behavior, FX chaining, scene save/load, and piano-roll editing.

## Change Log

- Added the MCP2000-style sampler with pad banks, waveform preview, and external WAV loading.
- Moved sampler audio out of embedded base64 storage into `samples/mcp2000_sounds/`.
- Added the local HTTP server and double-click Windows launcher.
- Added melodic arpeggiator controls and sequencer note-pool support.
- Moved MIDI IN/OUT controls into instrument track headers.
- Added FX pedal creation and output chaining.
- Fixed piano-roll left-edge note extension so note starts can be dragged earlier.
- Biased drum randomizer output toward basic 4/4 beat structure.
- Added GitHub Pages entry files: `index.html` and `.nojekyll`.
- Split app styling and runtime code into `VeggieLoops.css` and `VeggieLoops.js`.
- Split static app defaults and sampler manifests into `VeggieLoops.config.js`.

To smoke-test the demo, WAV download and Scene Chain in Chromium, run
`python -m http.server 49341` in one terminal and
`python tests/synkopa-workflow.py` in another with Python Playwright installed.
Set `CHROMIUM_PATH` if using a system Chromium.
