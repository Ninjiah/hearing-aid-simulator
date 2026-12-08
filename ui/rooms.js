/* Simulator rooms. Levels are dB(A) at the listener: the lower half of the typical ranges in the "Hemma noise disturbances"
   list (people turn the TV down when they talk); the user can change each one in steps.
   Sounds: sim/<room>/<id>.mp3, made by gen_sim_sounds.py from ElevenLabs sound effects (eleven_text_to_sound_v3); talker: ElevenLabs eleven_v4, Swedish voice Evelina.
   az: direction from the listener in degrees (0 = straight ahead, where the talker sits; + = right, - = left). The listener sits
   on the sofa facing the armchair, so the back wall (TV, shelf, fan, window) is on the left and the coffee table side on the right.
   absorbers: acoustic items the user can toggle; area = absorption in m² sabine. RT60 = 0.161 * volume / total area.
   Living room: furnished 0.35 s, without rug or curtains 0.45 s, without both 0.62 s, bare 0.77 s, with panels 0.24 s. */
window.ROOMS = [{
  id: 'vardagsrum', env: 'home',
  name: { sv: 'Vardagsrummet', en: 'Living room' }, envName: { sv: 'Hemma', en: 'Home' },
  volume: 50, baseArea: 6, sofaArea: 4.5, talkerDistance: 1.5, talkerAz: 0,
  talker: { url: 'sim/vardagsrum/talker.mp3' },
  absorbers: [
    { id: 'curtains', area: 5, on: true, name: { sv: 'Gardiner', en: 'Curtains' } },
    { id: 'rug', area: 5, on: true, name: { sv: 'Matta', en: 'Rug' } },
    { id: 'shelf', area: 2.5, on: true, name: { sv: 'Bokhylla', en: 'Bookshelf' } },
    { id: 'panels', area: 10, on: false, name: { sv: 'Akustikplattor', en: 'Acoustic panels' } }
  ],
  sources: [
    { id: 'tvnews', az: -40, level: 58, speechLike: true, group: 'tv', name: { sv: 'TV: nyheter', en: 'TV: news' }, url: 'sim/vardagsrum/tvnews.mp3' },
    { id: 'tvsport', az: -40, level: 62, speechLike: true, group: 'tv', name: { sv: 'TV: sport', en: 'TV: sports' }, url: 'sim/vardagsrum/tvsport.mp3' },
    { id: 'radio', az: -80, level: 55, speechLike: true, name: { sv: 'Radio', en: 'Radio' }, url: 'sim/vardagsrum/radio.mp3' },
    { id: 'fan', az: -60, level: 48, name: { sv: 'Golvfläkt', en: 'Floor fan' }, url: 'sim/vardagsrum/fan.mp3' },
    { id: 'wind', az: -60, level: 72, wind: true, name: { sv: 'Fläkten blåser på hörapparaten', en: 'Fan blowing on the hearing aid' }, url: 'sim/vardagsrum/wind.mp3' },
    { id: 'vacuum', az: -20, level: 70, name: { sv: 'Dammsugare', en: 'Vacuum cleaner' }, url: 'sim/vardagsrum/vacuum.mp3' },
    { id: 'robot', az: 70, level: 54, drift: 5, name: { sv: 'Robot\u00addammsugare', en: 'Robot vacuum' }, url: 'sim/vardagsrum/robot.mp3' },
    { id: 'dog', az: 30, level: 78, event: true, every: [5, 12], name: { sv: 'Hund som skäller', en: 'Barking dog' }, url: 'sim/vardagsrum/dog.mp3' },
    { id: 'console', az: -45, level: 33, name: { sv: 'Spelkonsol', en: 'Games console' }, url: 'sim/vardagsrum/console.mp3' },
    { id: 'traffic', az: -125, level: 48, name: { sv: 'Trafik genom öppet fönster', en: 'Traffic through an open window' }, url: 'sim/vardagsrum/traffic.mp3' },
    { id: 'phone', az: 35, level: 58, event: true, every: [12, 25], name: { sv: 'Telefon', en: 'Phone' }, url: 'sim/vardagsrum/phone.mp3' }
  ]
}];
