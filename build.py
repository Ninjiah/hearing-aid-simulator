import base64, json
scenes=[
 ({"sv":"Vardagsrum, mormor pratar","en":"Living room, grandparent talking"},{"sv":"Tyst rum, 1 meter bort, ett kylskåp som surrar","en":"Quiet room, 1 m away, a fridge humming"},"livingroom"),
 ({"sv":"Klassrum, läraren längst fram","en":"Classroom, teacher at the front"},{"sv":"Läraren 3 meter bort, klasskamrater pratar, ventilation","en":"Teacher 3 m away, classmates chatting, ventilation"},"classroom"),
 ({"sv":"Kafédisk","en":"Café counter"},{"sv":"Fullt kafé: prat, koppar och tallrikar, hårda ytor","en":"Busy café: chatter, cups and plates, hard surfaces"},"cafe"),
 ({"sv":"Idrottshall","en":"Sports hall"},{"sv":"Tränaren långt bort, studsande bollar, lång efterklang","en":"Coach far away, bouncing balls, long echo"},"hall")]
S=[{"name":n,"desc":d,"fsSPL":118,"quiet":2.4,"mp3":base64.b64encode(open(f'scenes/{f}.mp3','rb').read()).decode()} for n,d,f in scenes]
t=open('src/template.html').read().replace('/*DSP*/',open('src/dsp.js').read()).replace('/*SCENES*/',json.dumps(S,ensure_ascii=False))
open('index.html','w').write(t); print(len(t))
