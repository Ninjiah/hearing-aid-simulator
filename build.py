import base64, json
scenes=[
 ("Living room, grandparent talking","Quiet room, 1 m away, a fridge humming","livingroom"),
 ("Classroom, teacher at the front","Teacher 3 m away, classmates chatting, ventilation","classroom"),
 ("Café counter","Busy café: chatter, cups and plates, hard surfaces","cafe"),
 ("Sports hall","Coach far away, bouncing balls, long echo","hall")]
S=[{"name":n,"desc":d,"fsSPL":118,"quiet":2.4,"mp3":base64.b64encode(open(f'scenes/{f}.mp3','rb').read()).decode()} for n,d,f in scenes]
t=open('src/template.html').read().replace('/*DSP*/',open('src/dsp.js').read()).replace('/*SCENES*/',json.dumps(S))
open('index.html','w').write(t); print(len(t))
