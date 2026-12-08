/* Simulator rooms. Levels are dB(A) at the listener: the lower half of the typical ranges in the "Hemma noise disturbances"
   list (people turn the TV down when they talk); the user can change each one in steps.
   Sounds: sim/<room>/<id>.mp3, made by gen_sim_sounds.py from ElevenLabs sound effects (eleven_text_to_sound_v3); talker: ElevenLabs eleven_v4, Swedish voice Evelina.
   absorbers: acoustic items the user can toggle; area = absorption in m² sabine. RT60 = 0.161 * volume / total area.
   Living room: furnished 0.35 s, without rug or curtains 0.45 s, without both 0.62 s, bare 0.77 s, with panels 0.24 s. */
window.ROOMS = [{
  id: 'vardagsrum', env: 'home',
  name: { sv: 'Vardagsrummet', en: 'Living room' }, envName: { sv: 'Hemma', en: 'Home' },
  volume: 50, baseArea: 6, sofaArea: 4.5, talkerDistance: 1.5,
  talker: { url: 'sim/vardagsrum/talker.mp3' },
  absorbers: [
    { id: 'curtains', area: 5, on: true, name: { sv: 'Gardiner', en: 'Curtains' } },
    { id: 'rug', area: 5, on: true, name: { sv: 'Matta', en: 'Rug' } },
    { id: 'shelf', area: 2.5, on: true, name: { sv: 'Bokhylla', en: 'Bookshelf' } },
    { id: 'panels', area: 10, on: false, name: { sv: 'Akustikplattor', en: 'Acoustic panels' } }
  ],
  sources: [
    { id: 'tvnews', level: 58, speechLike: true, group: 'tv', name: { sv: 'TV: nyheter', en: 'TV: news' }, url: 'sim/vardagsrum/tvnews.mp3' },
    { id: 'tvsport', level: 62, speechLike: true, group: 'tv', name: { sv: 'TV: sport', en: 'TV: sports' }, url: 'sim/vardagsrum/tvsport.mp3' },
    { id: 'radio', level: 55, speechLike: true, name: { sv: 'Radio', en: 'Radio' }, url: 'sim/vardagsrum/radio.mp3' },
    { id: 'fan', level: 48, name: { sv: 'Golvfläkt', en: 'Floor fan' }, url: 'sim/vardagsrum/fan.mp3' },
    { id: 'wind', level: 72, wind: true, name: { sv: 'Fläkten blåser på hörapparaten', en: 'Fan blowing on the hearing aid' }, url: 'sim/vardagsrum/wind.mp3' },
    { id: 'vacuum', level: 70, name: { sv: 'Dammsugare', en: 'Vacuum cleaner' }, url: 'sim/vardagsrum/vacuum.mp3' },
    { id: 'robot', level: 54, drift: 5, name: { sv: 'Robot\u00addammsugare', en: 'Robot vacuum' }, url: 'sim/vardagsrum/robot.mp3' },
    { id: 'dog', level: 78, event: true, every: [5, 12], name: { sv: 'Hund som skäller', en: 'Barking dog' }, url: 'sim/vardagsrum/dog.mp3' },
    { id: 'console', level: 33, name: { sv: 'Spelkonsol', en: 'Games console' }, url: 'sim/vardagsrum/console.mp3' },
    { id: 'traffic', level: 48, name: { sv: 'Trafik genom öppet fönster', en: 'Traffic through an open window' }, url: 'sim/vardagsrum/traffic.mp3' },
    { id: 'phone', level: 58, event: true, every: [12, 25], name: { sv: 'Telefon', en: 'Phone' }, url: 'sim/vardagsrum/phone.mp3' }
  ]
}];
