/* Simulator rooms. Levels are dB(A) at the listener (typical values from the "Hemma noise disturbances" list).
   Sounds: sim/<room>/<id>.mp3, made by gen_sim_sounds.py from ElevenLabs sound effects (eleven_text_to_sound_v3); talker: ElevenLabs eleven_v4, Swedish voice Evelina.
   absorbers: acoustic items the user can toggle; area = absorption in m² sabine. RT60 = 0.161 * volume / total area. */
window.ROOMS = [{
  id: 'vardagsrum', env: 'home',
  name: { sv: 'Vardagsrummet', en: 'Living room' }, envName: { sv: 'Hemma', en: 'Home' },
  volume: 50, baseArea: 8.5, sofaArea: 4.5, talkerDistance: 1.5,
  talker: { url: 'sim/vardagsrum/talker.mp3' },
  absorbers: [
    { id: 'curtains', area: 4, on: true, name: { sv: 'Gardiner', en: 'Curtains' } },
    { id: 'rug', area: 3, on: true, name: { sv: 'Matta', en: 'Rug' } },
    { id: 'shelf', area: 2.5, on: true, name: { sv: 'Bokhylla', en: 'Bookshelf' } },
    { id: 'panels', area: 8, on: false, name: { sv: 'Akustikplattor', en: 'Acoustic panels' } }
  ],
  sources: [
    { id: 'tvnews', level: 62, speechLike: true, group: 'tv', name: { sv: 'TV: nyheter', en: 'TV: news' }, url: 'sim/vardagsrum/tvnews.mp3' },
    { id: 'tvsport', level: 66, speechLike: true, group: 'tv', name: { sv: 'TV: sport', en: 'TV: sports' }, url: 'sim/vardagsrum/tvsport.mp3' },
    { id: 'radio', level: 60, speechLike: true, name: { sv: 'Radio', en: 'Radio' }, url: 'sim/vardagsrum/radio.mp3' },
    { id: 'fan', level: 52, name: { sv: 'Golvfläkt', en: 'Floor fan' }, url: 'sim/vardagsrum/fan.mp3' },
    { id: 'wind', level: 76, wind: true, name: { sv: 'Fläkten blåser på hörapparaten', en: 'Fan blowing on the hearing aid' }, url: 'sim/vardagsrum/wind.mp3' },
    { id: 'vacuum', level: 74, name: { sv: 'Dammsugare', en: 'Vacuum cleaner' }, url: 'sim/vardagsrum/vacuum.mp3' },
    { id: 'robot', level: 58, drift: 5, name: { sv: 'Robotdammsugare', en: 'Robot vacuum' }, url: 'sim/vardagsrum/robot.mp3' },
    { id: 'dog', level: 82, event: true, every: [5, 12], name: { sv: 'Hund som skäller', en: 'Barking dog' }, url: 'sim/vardagsrum/dog.mp3' },
    { id: 'console', level: 40, name: { sv: 'Spelkonsol', en: 'Games console' }, url: 'sim/vardagsrum/console.mp3' },
    { id: 'traffic', level: 52, name: { sv: 'Trafik genom öppet fönster', en: 'Traffic through an open window' }, url: 'sim/vardagsrum/traffic.mp3' },
    { id: 'phone', level: 64, event: true, every: [12, 25], name: { sv: 'Telefon', en: 'Phone' }, url: 'sim/vardagsrum/phone.mp3' }
  ]
}];
