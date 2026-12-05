const D=require('../engine/dsp.js'),fs=require('fs');
const FS=48000, rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length), db=a=>20*Math.log10(rms(a))+100;
const sine=(f,dB,n)=>Float32Array.from({length:n},(_,i)=>Math.SQRT2*10**((dB-100)/20)*Math.sin(2*Math.PI*f*i/FS));
const flat=[0,0,0,0,0,0,0,0], mod=[40,45,50,55,60,65,70,70];
// HA with 0 loss: pass-through? (gain 0, plus receiver & mic noise)
let ha=D.makeHearingAid(FS,flat); let y=ha.process(sine(1000,65,FS));
console.log('HA flat 1k 65 ->',db(y.slice(FS/2)).toFixed(1),'latency ms',ha.latencyMs.toFixed(1));
// impulse delay
let imp=new Float32Array(4096); imp[100]=1; let st=D.makeHearingLoss(FS,flat); let o=st.process(imp); let mx=0,mi=0; o.forEach((v,i)=>{if(Math.abs(v)>mx){mx=Math.abs(v);mi=i}}); console.log('HL flat impulse peak at',mi,'amp',mx.toFixed(3));
ha=D.makeHearingAid(FS,mod);
for (const f of [500,2000,4000]) for (const L of [50,65,80,95]) { const y=ha.process(sine(f,L,FS)); const p=ha.presc[ha.layout.bands.findIndex(b=>f>=b.lo&&f<b.hi)]; console.log(`HA mod f${f} in ${L} -> out ${db(y.slice(FS/2)).toFixed(1)} (static band calc ${(L+D.wdrcGain(p,L)).toFixed(1)}) cr ${p.cr.toFixed(2)} mpo ${p.mpo.toFixed(0)}`);}
const hl=D.makeHearingLoss(FS,mod);
for (const f of [500,2000,4000]) for (const L of [40,60,80,100]) { const y=hl.process(sine(f,L,FS)); console.log(`HL f${f} in ${L} -> ${db(y.slice(FS/2)).toFixed(1)}`);}
console.log(ha.layout.bands.map(b=>`${b.fc.toFixed(0)}:${b.k0}-${b.k1} ltass${b.ltass.toFixed(0)}`).join(' '));
