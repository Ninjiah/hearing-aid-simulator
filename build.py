"""Builds dist/standalone.html: the main app as ONE self-contained file (engine, interface, CSS and example
scenes inlined). Used for the Claude preview and for offline use. The hosted site (GitHub Pages) uses the
separate files directly and needs no build."""
import base64, json, re, os
src = open('index.html', encoding='utf-8').read()
src = src.replace('<link rel="stylesheet" href="ui/app.css">', '<style>\n' + open('ui/app.css', encoding='utf-8').read() + '</style>')
def inline(m):
    path = m.group(1); code = open(path, encoding='utf-8').read()
    if path == 'ui/scenes.js':
        names = re.findall(r"url: '(scenes/[^']+)'", code)
        mp3 = [base64.b64encode(open(n, 'rb').read()).decode() for n in names]
        code += '\nwindow.SCENES.forEach((s, i) => { s.mp3 = ' + json.dumps(mp3) + '[i]; });\n'
    return '<script>\n' + code.replace('</script', '<\\/script') + '\n</script>'
out = re.sub(r'<script src="([^"]+)"></script>', inline, src)
os.makedirs('dist', exist_ok=True)
open('dist/standalone.html', 'w', encoding='utf-8').write(out)
print('dist/standalone.html', len(out))
