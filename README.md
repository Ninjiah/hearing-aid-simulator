# Hearing aid listening simulator

A browser app that helps people with normal hearing understand listening with a hearing aid, and rate how good a room is for speech.

- **Environment score** (opening tab): live microphone, no settings. Scores background noise, speech-to-noise ratio and echo against targets for hearing aid users, with tips.
- **Simulate hearing**: draw an audiogram and compare normal hearing, the loss unaided, the hearing aid output and the aided perception, using example scenes, your own file or the live mic.

All audio is processed on the device (Web Audio). Nothing is recorded or uploaded.

## Build

`index.html` is generated: `python3 build.py` inlines `src/dsp.js` and the example scenes (`scenes/*.mp3`) into `src/template.html`.
`gen_scenes.py` regenerates the scenes with Piper TTS (Swedish NST voice, CC0; LibriTTS voices, CC BY 4.0).

## Limits

Rough approximation for awareness, not a clinical tool. The prescription is DSL v5 / NAL-like, not the licensed formulas. Phone and laptop microphones are uncalibrated, so absolute levels are approximate.
