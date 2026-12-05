const D=require('../engine/dsp.js'),fs=require('fs');
const mod=[40,45,50,55,60,65,70,70];
for (const n of ['livingroom','classroom','cafe','hall']) {
  const b=fs.readFileSync(`/tmp/gen/${n}.f32`); const x=new Float32Array(b.buffer,b.byteOffset,b.length/4).map(v=>v*8);
  const an=new D.RoomAnalyzer(32000); const t0=Date.now(); for(let i=0;i<x.length;i+=1024){an.phase=i<2.4*32000?'quiet':'talk'; an.push(x.subarray(i,i+1024))}
  const s=an.summary(mod,'dsl'); const sc=D.scoreRoom(s);
  const t1=Date.now(); const h=D.makeHearingAid(32000,mod), l=D.makeHearingLoss(32000,mod); l.process(h.process(x)); const t2=Date.now();
  console.log(n, JSON.stringify(s,(k,v)=>typeof v==='number'?+v.toFixed(2):v), sc.total, sc.grade, `an ${t1-t0}ms proc ${t2-t1}ms`);
}
