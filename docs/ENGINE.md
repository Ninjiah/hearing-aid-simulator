# Hearing engine API

The engine is everything that is not the interface: audio, microphone, hearing aid and hearing loss
simulation, room analysis and scoring. It runs entirely in the browser and has no DOM code and no
user-facing text. An interface loads it and talks to it through methods and events.

```html
<script src="engine/dsp.js"></script>     <!-- signal processing, pure functions/classes -->
<script src="engine/engine.js"></script>  <!-- browser layer: window.HearingEngine -->
<script src="ui/i18n.js"></script>        <!-- optional: shared Swedish/English text + Lang() helper -->
```

Both scripts are plain files (no build step), so they also work from `file://` and on GitHub Pages.
`room/index.html` is a complete second interface in about 50 lines and is the best starting point.

## RoomMonitor: live listening environment score

```js
const room = new HearingEngine.RoomMonitor({ windowSec: 30 });
room.on('update', r => { /* every second */ });
await room.start();   // asks for the microphone; must be called from a tap/click
room.stop();
const c = await room.clap();  // {ok:true, rt} or {ok:false, why}
await room.guided({ quiet: 10, talk: 15 });  // guided check, emits 'step'; room.skip() jumps to free listening
room.measure('quiet' | 'talk', sec?);           // on-demand measurement (default 10 s / 15 s), emits 'measure' {phase,left} / {phase,done,ok}; kept until re-measured. room.measured(phase), room.measuring
room.setListen(true, { audiogram, rule });  // hear the room live through the hearing aid (perceived), headphones only
room.setListenMode('aid' | 'child');           // 'child' (default): HA + hearing loss; 'aid': HA output only, trimmed -20 dB. Saved as hs_listenMode.
```

Properties: `running`, `state`, `result` (last update), `listening`.

Events:

| event | data |
|---|---|
| `state` | `{state}`: `idle`, `live`, `blocked` (no mic permission), `muted` (mic gives silence) |
| `update` | result object, below |
| `sharp` | `{level, stats}` each time a sharp sound is heard |
| `clap` | same as the `clap()` result |
| `step` | `{step: 'quiet'|'talk'|'clap'|'done'|'aborted', left}` during `guided()` |
| `listen` | `{on}` when listen-through-the-aid starts or stops |

Result object:

```js
{
  score: 0..100,
  grade: 'good' | 'ok' | 'hard' | 'vhard',
  headline: 'good' | 'noise' | 'snr' | 'rt' | 'sharp' | 'wait',  // main problem, for one sentence
  tips: ['lowerNoise', 'closer', ...],   // keys, most useful first (text in ui/i18n.js as t_<key> and s_<key>)
  parts: { noise, snr, rt, sharp },      // 0..100 per factor, null if not measured
  values: { noiseA /* dB(A) */, snr /* dB or null */, rt /* s or null */, rtSource: 'clap'|'blind' },
  sharp: { status: 'none'|'once'|'sometimes'|'recurring', total, last60 },
  speaking: true|false,                  // activity in the last second
  history: [dB(A) per 100 ms ...]        // last 60 s, for charts
}
```

Clap failure reasons: `clapQuiet`, `clapNoDecay`, `clapNone`, `notRunning`.

A successful `clap()` resolves `{ok: true, rt, last, bands, n}`: `rt` is the mean over this session's claps, `bands` the mean
reverberation time per octave `{125, 250, 500, 1000, 2000, 4000}` (s or null). Per octave the decay is noise-compensated,
truncated where it meets the background, Schroeder-integrated and fitted over -5..-25 dB (T20), else T15/T10; an octave needs
the clap 20 dB above its background. A balloon pop gives better low octaves than a hand clap. `room.rtBands()` gives the same means.

`room.snapshot(hl, rule)` returns everything worth saving about the current measurement:
`{at, seconds, leq, l10, l90, lmax, noiseA, noiseMeasured, speechA, snr, talkMeasured, rt, rtBands, claps, sharp, sii, siiUn, cal: {offset, saved}, mic}`.
Level statistics (LAeq, LA10, LA90, LAmax from 100 ms blocks) cover the whole session since Start, except while a clap is analysed.

## Saved room measurements

`HearingEngine.rooms` (localStorage `hs_rooms`, this browser only): `list()`, `get(id)`, `create(name, type)`, `update(id, fields)`,
`remove(id)`, `add(id, measurement)`, `removeItem(id, mid)`, `positions()`, `exportJson()`, `importJson(text)`.
A measurement is a snapshot plus `{pos, stage: 'before'|'after', cond: 'empty'|'active', note, profile, hl}`.
`HearingEngine.LIMITS` holds the reference values the report compares with (approximate SS 25268 sound class C for classrooms and
preschools: reverberation ≤ 0.5 s, 125 Hz ≤ 0.6 s; installation noise ≤ 30 dB(A); speech +15 dB above background).

## Simulator: hear through a hearing aid

```js
const sim = new HearingEngine.Simulator();       // audiogram/rule remembered between visits
sim.setAudiogram([40,45,50,55,60,65,70,70]);     // dB HL at 250,500,1k,2k,3k,4k,6k,8k Hz
sim.setRule('dsl');                              // 'dsl' child-like or 'nal' adult-like
await sim.loadScene(SCENES[1], 1);               // or sim.loadFile(file, 65) / sim.loadBuffer(x, fs, source)
sim.play(); sim.setMode('aided'); sim.setVolume(0); sim.stop();
await sim.startLive(); sim.setMonitor(true); sim.stopLive();
await sim.roomCheck(step => {});                 // 'quiet' -> 'talk' -> 'clap' -> 'done'
sim.currentLevels();                             // {levels (dB SPL per band), layout} for drawing, or null
sim.fitting();                                   // prescription table rows
```

Modes: `normal`, `unaided` (hearing loss), `aided` (perceived with the aid), `haout` (aid output).

Events: `status {key, vars}` (keys listed in engine.js, text in i18n.js), `playing {playing}`,
`score {summary, source}`, `fitting {rows}`, `live {on}`, `processed`.

## Shared

- `HearingEngine.calibration.get() / set(db) / matchReading(analyzer, dBA)`: microphone offset, saved in the browser.
- `HearingEngine.mic`: after start, `{label, bluetoothInput, bluetoothPresent, switched}`. The engine prefers the built-in mic when a Bluetooth headset is connected; browsers (especially iOS) may ignore that.
- `HearingEngine.audiograms.list() / save(name, hl, rule) / get(name) / remove(name)`: named audiograms saved in this browser only (localStorage).
- `HearingEngine.resume()`: unlock audio (call from a tap on iOS).
- `HearingEngine.dsp`: the raw DSP functions (`scoreRoom`, `RoomAnalyzer`, `makeHearingAid`, `makeHearingLoss`, ...), also usable in Node for tests.

## Making a new interface

1. Copy `room/index.html` (or start empty) and load the two engine scripts.
2. Listen to events and draw what you want. Use `Lang()` from `ui/i18n.js` for text, or your own.
3. Add new text keys to `ui/i18n.js` in both `sv` and `en`.

## LevelMeter (calibration)
```js
const m = new HearingEngine.LevelMeter({ avgSec: 2 });
await m.start(); m.on('level', e => e.la);   // live dB(A), averaged over avgSec
m.level(3); m.stop();
HearingEngine.calibration.set(db) / .offset / .savedAt / .markSaved() / .reset()   // default 115 = uncalibrated
```
