/* Example scenes. fsSPL: dB SPL that a full-scale RMS of 1.0 in the file represents. quiet: seconds of noise-only lead-in (used as the silence step). */
window.SCENES = [
  { name: { sv: 'Vardagsrum, mormor pratar', en: 'Living room, grandparent talking' }, desc: { sv: 'Tyst rum, 1 meter bort, ett kylskåp som surrar', en: 'Quiet room, 1 m away, a fridge humming' }, url: 'scenes/livingroom.mp3', fsSPL: 118, quiet: 2.4 },
  { name: { sv: 'Klassrum, läraren längst fram', en: 'Classroom, teacher at the front' }, desc: { sv: 'Läraren 3 meter bort, klasskamrater pratar, ventilation', en: 'Teacher 3 m away, classmates chatting, ventilation' }, url: 'scenes/classroom.mp3', fsSPL: 118, quiet: 2.4 },
  { name: { sv: 'Kafédisk', en: 'Café counter' }, desc: { sv: 'Fullt kafé: prat, koppar och tallrikar, hårda ytor', en: 'Busy café: chatter, cups and plates, hard surfaces' }, url: 'scenes/cafe.mp3', fsSPL: 118, quiet: 2.4 },
  { name: { sv: 'Idrottshall', en: 'Sports hall' }, desc: { sv: 'Tränaren långt bort, studsande bollar, lång efterklang', en: 'Coach far away, bouncing balls, long echo' }, url: 'scenes/hall.mp3', fsSPL: 118, quiet: 2.4 }
];
