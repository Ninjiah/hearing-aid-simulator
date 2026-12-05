import numpy as np, subprocess, wave, json, os, sys
rng=np.random.default_rng(7)
FS=32000; T=13.0; N=int(FS*T)
SV='/tmp/dl/voice-sv-se-nst-medium/sv-se-nst-medium.onnx'
EN='/tmp/dl/voice-en-us-libritts-high/en-us-libritts-high.onnx'
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'scenes'); TMP='/tmp/gen'
def tts(model,text,spk=0,ls=1.0,name='x'):
    f=f'{TMP}/{name}.wav'
    subprocess.run(['/tmp/venv/bin/piper','-m',model,'-s',str(spk),'--length-scale',str(ls),'-f',f],input=text.encode(),check=True,capture_output=True)
    w=wave.open(f); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16)/32768.0
    # resample 22050->32000 via FFT
    n2=int(round(len(x)*FS/sr)); X=np.fft.rfft(x); Y=np.zeros(n2//2+1,complex); m=min(len(X),len(Y)); Y[:m]=X[:m]
    return np.fft.irfft(Y,n2)*n2/len(x)
def active_rms(x):
    h=int(0.05*FS); e=np.sqrt(np.convolve(x**2,np.ones(h)/h,'same')); m=e>e.max()*0.03
    return np.sqrt(np.mean(x[m]**2))
def set_level(x,db,active=False):
    r=active_rms(x) if active else np.sqrt(np.mean(x**2)); return x*10**((db-100)/20)/r
def fftconv(a,b):
    n=len(a)+len(b)-1; L=1<<int(np.ceil(np.log2(n))); return np.fft.irfft(np.fft.rfft(a,L)*np.fft.rfft(b,L),L)[:n]
def ir(rt,drr_db,length=None):
    L=int(FS*min(rt*1.3,2.5)); t=np.arange(L)/FS
    # band-split tail: slightly longer decay at low freq
    tail=rng.standard_normal(L)*np.exp(-6.91*t/rt)
    tail[:int(0.004*FS)]=0
    tail/=np.sqrt(np.sum(tail**2)); tail*=10**(-drr_db/20)
    h=tail.copy(); h[0]+=1.0
    # mild HF absorption on tail via one-pole lowpass
    return h
def lp(x,fc):
    a=np.exp(-2*np.pi*fc/FS); y=np.zeros_like(x); s=0.0
    for i in range(len(x)): s=(1-a)*x[i]+a*s; y[i]=s
    return y
def pink(n):
    X=np.fft.rfft(rng.standard_normal(n)); f=np.arange(len(X)); f[0]=1; return np.fft.irfft(X/np.sqrt(f),n)
def place(buf,x,t0):
    i=int(t0*FS); e=min(len(buf),i+len(x)); buf[i:e]+=x[:e-i]
def babble(nspk,seed_texts,rt):
    b=np.zeros(N)
    for k in range(nspk):
        t=seed_texts[k%len(seed_texts)]
        if k%3==2: x=tts(SV,t[1],0,0.9+0.1*k%3,f'b{k}')
        else: x=tts(EN,t[0],int(rng.integers(0,900)),1.0,f'b{k}')
        x=set_level(x,70,True); x=fftconv(x,ir(rt,-6))[:]
        # loop to fill
        start=-rng.uniform(0,2); 
        while start<T: place(b,x,max(start,0)) if start>=0 else place(b,x[int(-start*FS):],0); start+=len(x)/FS+rng.uniform(0.2,0.8)
    return b
texts=[("I told her we could meet after lunch, maybe around two.","Vi kan väl ses efter lunch, kanske runt två."),
 ("Did you see the game last night? It went to overtime.","Såg du matchen igår? Den gick till förlängning."),
 ("No, the red one is mine, yours is over there by the door.","Nej, den röda är min, din ligger där borta vid dörren."),
 ("We need more paper for the printer before Friday.","Vi behöver mer papper till skrivaren före fredag."),
 ("My brother just moved to a new flat in the city.","Min bror har precis flyttat till en ny lägenhet i stan."),
 ("Can you pass the water please, thank you so much.","Kan du skicka vattnet, tack så mycket.")]
def clatter(n_events):
    c=np.zeros(N)
    for _ in range(n_events):
        L=int(FS*rng.uniform(0.08,0.3)); t=np.arange(L)/FS; s=np.zeros(L)
        for f in rng.uniform(1500,7000,4): s+=np.sin(2*np.pi*f*t+rng.uniform(0,6))*rng.uniform(.3,1)
        s*=np.exp(-t/rng.uniform(0.02,0.08)); s[:int(0.002*FS)]+=rng.standard_normal(int(0.002*FS))*2
        s=set_level(s,rng.uniform(60,70)); place(c,s,rng.uniform(0,T-0.4))
    return c
def write(name,x,meta,sp=None):
    x=x[:N]
    if sp is not None:
        sp=sp[:N]; (sp/8).astype('<f4').tofile(f'{TMP}/{name}_sp.f32'); ((x-sp)/8).astype('<f4').tofile(f'{TMP}/{name}_nz.f32'); f=x/8.0  # fsSPL = 118: dBSPL = 20log10(rms)+118
    pk=np.max(np.abs(f)); assert pk<1, (name,pk)
    raw=f'{TMP}/{name}.f32'; f.astype('<f4').tofile(raw)
    pcm=f'{TMP}/{name}_pcm.wav'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar',str(FS),'-ac','1','-i',raw,'-c:a','libmp3lame','-b:a','64k',f'{OUT}/{name}.mp3'],check=True)
    np.save(f'{TMP}/{name}.npy',f)
    meta['peak_dbfs']=float(20*np.log10(pk)); print(name,meta)
scenes={}
teacher="Hej allihop. Ta fram era matteböcker och slå upp sidan fyrtiotvå. Idag ska vi prata om bråk, och sedan får ni jobba två och två."
granny="Vet du vad, jag bakade kanelbullar i morse. Vill du ha en kopp kaffe till? Berätta nu, hur gick det i skolan idag?"
cafe="Jag tar en kaffe och en ostfralla, tack. Nej, ingen påse. Kan jag betala med kort? Tack så mycket, ha en bra dag."
hall="Alla samlas vid mittlinjen. Vi börjar med att värma upp i fem minuter, sen delar vi in er i fyra lag."
def speech(text,lvl,rt,drr,t0=2.6,ls=1.0,name='s'):
    x=tts(SV,text,0,ls,name); x=set_level(x,lvl,True); y=fftconv(x,ir(rt,drr)); b=np.zeros(N); place(b,y,t0); return b
# 1 quiet living room
s=speech(granny,63,0.45,6,name='s1'); n=set_level(lp(pink(N),300),33)+set_level(np.sin(2*np.pi*100*np.arange(N)/FS),22)
write('livingroom',s+n,{'speech':63,'noise':33,'rt':0.45},s)
# 2 classroom
s=speech(teacher,60,0.7,-2,name='s2'); bb=babble(6,texts,0.7); bb=set_level(bb,50); v=set_level(lp(pink(N),800),42)
write('classroom',s+bb+v,{'speech':60,'babble':50,'vent':42,'rt':0.7},s)
# 3 cafe
s=speech(cafe,66,0.9,2,name='s3'); bb=set_level(babble(10,texts,0.9),63); cl=clatter(14); cl=fftconv(cl,ir(0.9,0))[:N]
write('cafe',s+bb+cl,{'speech':66,'babble':63,'rt':0.9},s)
# 4 sports hall
s=speech(hall,64,1.8,-6,name='s4',ls=1.05); v=set_level(lp(pink(N),500),52)
balls=np.zeros(N)
for t in np.arange(0.8,T,0.9)+rng.uniform(-.1,.1,int((T-0.8)/0.9)+1)[:len(np.arange(0.8,T,0.9))]:
    L=int(0.03*FS); k=rng.standard_normal(L)*np.exp(-np.arange(L)/(0.004*FS)); place(balls,set_level(lp(k,1200),72),t)
balls=fftconv(balls,ir(1.8,-8))[:N]
write('hall',s+v+balls,{'speech':64,'vent':52,'rt':1.8},s)
