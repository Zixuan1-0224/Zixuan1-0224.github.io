# [S382] 教學時移動鍵、奔跑鍵下面的小字拿掉（塞在光圈裡很擠）。用法：python3 -I bak/p382.py .
import os, re, sys
root = sys.argv[1]
out = {}
def load(p):
    if p not in out:
        out[p] = open(os.path.join(root, p), 'rb').read().decode('utf-8')
    return out[p]
def rep(p, old, new):
    s = load(p); n = s.count(old)
    if n != 1: sys.exit('FAIL %s %d %s' % (p, n, old[:60]))
    out[p] = s.replace(old, new)
J, C = 'js/play.main.js', 'css/play.css'
rep(J, '<span class="tm-cap">移動</span>', '')
rep(J, "p: '點「奔跑」開始跑，再點一下變回走路。'", "p: '點小人鍵開始跑，再點一下走路。'")
for pat in (r'body\.tmove #dpad>#runBtn::after\{content:"奔跑";[^}]*\}', r'body\.tmove #dpad>#runBtn::after\{top:calc\(100% \+ 22px\)\}[^\r\n]*'):
    s = load(C); s, n = re.subn(pat, '/* [S382] 不放小字 */', s)
    if n != 1: sys.exit('FAIL css %d %s' % (n, pat))
    out[C] = s
rep(J, 'const CUR = 546', 'const CUR = 547') if 'const CUR = 546' in load(J) else rep('play.html', 'CUR = 546', 'CUR = 547')
rep('play.html', 'play.main.js?v=546', 'play.main.js?v=547')
rep('play.html', 'play.css?v=431', 'play.css?v=432')
rep('ver.json', '546', '547')
for p, s in out.items():
    open(os.path.join(root, p), 'wb').write(s.encode('utf-8'))
print('OK', ', '.join(out))
