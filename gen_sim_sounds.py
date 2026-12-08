"""Prepares the Simulator room sounds: python3 gen_sim_sounds.py <source dir> [<talker wav>]
Source dir holds one file per sound (mp3/wav), named by id (fan.mp3, tvnews.mp3, ...). The noise sources were
generated with ElevenLabs sound effects; the talker with ElevenLabs speech (eleven_v4, Swedish voice Evelina).
Each sound is made mono 32 kHz, trimmed, made a seamless loop (1 s crossfade) unless it is a one-shot event,
and scaled so its A-weighted level is 70 dB(A) when played at gain 1 (internal units: 1.0 = 100 dB SPL,
so 70 dB(A) = A-weighted RMS 0.0316). The engine then sets each source's level in dB(A) at the listener.
Output: sim/<room>/<id>.mp3"""
import numpy as np, subprocess, sys, os, glob
FS = 32000
ROOM = 'vardagsrum'
EVENTS = {'dog', 'phone'}           # one-shot sounds, played at random intervals
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sim', ROOM)

def load(path):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(FS), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

def a_weight(x):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / FS); f2 = f ** 2
    ra = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2) + 1e-30)
    return np.fft.irfft(X * ra * 10 ** (2.0 / 20), len(x))

def level_a(x, active):
    """A-weighted RMS; for events and speech only over the active 100 ms blocks (within 20 dB of the loudest)."""
    y = a_weight(x); h = FS // 10
    e = np.array([np.mean(y[i:i + h] ** 2) for i in range(0, len(y) - h + 1, h)]) + 1e-20
    if active:
        top = np.percentile(10 * np.log10(e), 95); e = e[10 * np.log10(e) > top - 20]
    return np.sqrt(np.mean(e))

def trim(x, db=-45):
    h = FS // 100; e = np.array([np.max(np.abs(x[i:i + h])) for i in range(0, len(x), h)]) + 1e-12
    on = np.where(20 * np.log10(e / e.max()) > db)[0]
    return x[max(0, on[0] * h - h * 2):min(len(x), (on[-1] + 3) * h)]

def make_loop(x, cf=FS):
    x = x[FS // 4:]                                        # skip a possible fade-in
    if len(x) > 3 * cf: x = x[:len(x) - FS // 4]           # and fade-out
    w = np.sin(np.linspace(0, np.pi / 2, cf)) ** 2
    y = x[:-cf].copy(); y[:cf] = x[:cf] * w + x[-cf:] * (1 - w)
    return y

def save(x, name):
    os.makedirs(OUT, exist_ok=True)
    p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(FS), '-ac', '1', '-i', '-', '-b:a', '56k', os.path.join(OUT, name + '.mp3')],
                       input=x.astype(np.float32).tobytes(), check=True)

def prep(path, name, active):
    x = load(path); x -= x.mean()
    x = trim(x) if name in EVENTS or active else make_loop(x)
    x *= 10 ** ((70 - 100) / 20) / level_a(x, name in EVENTS or active)
    peak = np.max(np.abs(x))
    if peak > 0.99: print(f'  {name}: peak {peak:.2f} > 1, mp3 would clip; lowering the reference is needed')
    save(x, name); print(f'{name:10s} {len(x) / FS:5.1f} s  peak {20 * np.log10(peak):5.1f} dBFS')

if __name__ == '__main__':
    src = sys.argv[1]
    for f in sorted(glob.glob(os.path.join(src, '*'))):
        name, ext = os.path.splitext(os.path.basename(f))
        if ext.lower() in ('.mp3', '.wav') and not name.endswith('_raw'): prep(f, name, False)
    if len(sys.argv) > 2: prep(sys.argv[2], 'talker', True)
