# Hearing aid listening simulator

A browser app that helps people with normal hearing understand listening with a hearing aid, and rate how good a room is for speech. Swedish by default, English toggle.

Live: https://ninjiah.github.io/hearing-aid-simulator/

- **Ljudmiljö / Room** (opening tab): live microphone, no settings. Rates background noise, speech above noise, echo and sharp sounds against targets for hearing aid users, shown as a full-screen colour, a fog graph and one tip. Live lyssna plays the room through the child's hearing aid.
- **Sparade mätningar / Saved measurements** (#measurements, Spara button on the room screen): rooms and positions with background noise, LAeq/LA90/LAmax, speech above noise, reverberation time per octave from claps, before/after comparison against SS 25268 reference values, print/PDF report, CSV export and JSON backup. Stored only on the device.
- **Lyssningsexempel / Listening examples**: example scenes or your own file, heard with normal hearing, the loss unaided, the hearing aid output and the aided perception.
- **Inställningar / Settings**: language, the child's hearing, child/adult fitting, microphone calibration, about.
- **Installable app:** on iPhone tap Share, then "Add to Home Screen"; on Android, "Install app". Works offline after the first visit.
- **room/**: a second, minimal full-screen interface on the same engine (colour = result).

All audio is processed on the device. Nothing is recorded or uploaded.

## Structure: engine (backend) and interfaces (frontend)

```
engine/dsp.js      signal processing: filterbank, prescription, compression, hearing loss sim, room analysis, score
engine/engine.js   browser layer (window.HearingEngine): audio, microphone, RoomMonitor, Simulator, events
ui/i18n.js         Swedish/English text and Lang() helper, shared by interfaces
ui/scenes.js       example scene list
ui/app.css, ui/app.js, index.html   main interface (all tabs)
room/index.html    minimal second interface
scenes/*.mp3       example audio
docs/ENGINE.md     engine API for building new interfaces
```

Run `python3 build.py` after every change: it stamps version hashes on the engine/ui files (cache busting), regenerates `sw.js` (offline/installable app) and makes `dist/standalone.html`, a single self-contained file for offline use and the Claude preview. `gen_scenes.py` regenerates the example scenes with Piper TTS (Swedish NST voice, CC0; LibriTTS voices, CC BY 4.0). `node test/t1.js` and `node test/t2.js` check the DSP; `node test/t3.js` checks reverberation time per octave and the level statistics.

## Limits

Rough approximation for awareness, not a clinical tool. The prescription is DSL v5 / NAL-like, not the licensed formulas. Phone and laptop microphones are uncalibrated, so absolute levels are approximate.
