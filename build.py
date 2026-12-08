"""Builds dist/standalone.html: the main app as ONE self-contained file (engine, interface, CSS and example
scenes inlined). Used for the Claude preview and for offline use. The hosted site (GitHub Pages) uses the
separate files directly and needs no build."""
import base64, json, re, os, hashlib
# 1) cache-busting: stamp ?v=<content hash> on every local script/stylesheet in the hosted pages,
#    so phones never mix a new page with old cached JS/CSS (GitHub Pages caches files for 10 minutes)
def stamp(page):
    base = os.path.dirname(page)
    html = open(page, encoding='utf-8').read()
    def rep(m):
        attr, path = m.group(1), m.group(2)
        f = os.path.normpath(os.path.join(base, path))
        h = hashlib.sha1(open(f, 'rb').read()).hexdigest()[:8]
        return f'{attr}="{path}?v={h}"'
    html = re.sub(r'(src|href)="((?:\.\./)?(?:engine|ui)/[^"?]+)(?:\?v=[0-9a-f]+)?"', rep, html)
    open(page, 'w', encoding='utf-8').write(html)
for page in ('index.html', 'room/index.html'):
    stamp(page)

# 2) service worker for the installable app: precache the current versioned files.
#    Pages are fetched network-first (updates arrive as soon as online), versioned files cache-first.
assets = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'icons/icon.svg']
assets += re.findall(r'(?:src|href)="((?:engine|ui)/[^"]+\?v=[0-9a-f]+)"', open('index.html', encoding='utf-8').read())
assets += re.findall(r"url: '(sim/[^']+)'", open('ui/rooms.js', encoding='utf-8').read())  # Simulator sounds work offline too
ver = hashlib.sha1((''.join(assets) + ''.join(hashlib.sha1(open(a, 'rb').read()).hexdigest() for a in assets if a.startswith('sim/'))).encode()).hexdigest()[:8]  # new sounds -> new cache
sw = open('sw.template.js', encoding='utf-8').read().replace('__VERSION__', ver).replace('__ASSETS__', json.dumps(assets))
open('sw.js', 'w', encoding='utf-8').write(sw)
src = open('index.html', encoding='utf-8').read()
src = re.sub(r'<link rel="stylesheet" href="ui/app.css[^"]*">', lambda m: '<style>\n' + open('ui/app.css', encoding='utf-8').read() + '</style>', src)
def inline(m):
    path = m.group(1).split('?')[0]; code = open(path, encoding='utf-8').read()
    if path == 'ui/scenes.js':
        names = re.findall(r"url: '(scenes/[^']+)'", code)
        mp3 = [base64.b64encode(open(n, 'rb').read()).decode() for n in names]
        code += '\nwindow.SCENES.forEach((s, i) => { s.mp3 = ' + json.dumps(mp3) + '[i]; });\n'
    if path == 'ui/rooms.js':  # Simulator sounds inlined as base64 mp3
        code = re.sub(r"url: '(sim/[^']+)'", lambda m: "mp3: '" + base64.b64encode(open(m.group(1), 'rb').read()).decode() + "'", code)
    return '<script>\n' + code.replace('</script', '<\\/script') + '\n</script>'
out = re.sub(r'<script src="([^"]+)"></script>', inline, src).replace('<body>', '<body><script>window.NO_SW = true;</script>', 1)
out = re.sub(r'<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n?', '', out)
os.makedirs('dist', exist_ok=True)
open('dist/standalone.html', 'w', encoding='utf-8').write(out)
print('dist/standalone.html', len(out))
