# -*- coding: utf-8 -*-
# [S377] 小鎮畫面：四角同一圓角、左右和下方卡片對齊。用法：python3 -I s377.py <tunein 資料夾>
import sys, os
web = sys.argv[1]
out = {}
def load(p):
    raw = open(p, 'rb').read()
    bom = raw.startswith(b'\xef\xbb\xbf')
    s = raw.decode('utf-8-sig')
    out[p] = [s.replace('\r\n', '\n'), '\r\n' in s, bom]
    return p
def sub(p, a, b):
    s = out[p][0]
    assert s.count(a) == 1, (os.path.basename(p), a[:70], s.count(a))
    out[p][0] = s.replace(a, b)

C = load(os.path.join(web, 'css/play.css'))
s = out[C][0]
i = s.index('/* ═════ [S376]')
j = s.index('\n}\n', i) + 3 if '\n}\n' in s[i:] else len(s)
out[C][0] = s[:i] + '''/* ═════ [S377] 直拿：小鎮畫面四角同一圓角，左右跟下面的卡片對齊（留邊 10），上下留白收窄 ═════ */
@media (orientation:portrait) and (max-width:600px){
  body.ufull #main{padding:calc(max(12px,env(safe-area-inset-top,0px)) + 4px) 0 0 !important}   /* 跟 #stTint 遮色條留 4px，貼太緊上圓角會出黑邊 */
  body.ufull #mapWrap,body.ufull #mapWrap.ufull{border-radius:28px !important}
  body.ufull #uFrame,body.ufull #mapWrap.ufull #uFrame{border-radius:28px !important}
  body.ufull .dockbar{margin-top:8px !important;margin-bottom:max(10px,env(safe-area-inset-bottom,0px)) !important}
}
''' + s[j:]

# 拿掉上一版畫在小鎮頁裡的兩個米色角
H = load(os.path.join(web, 'town3d.html'))
s = out[H][0]
i = s.index('<style>/* [S376]'); j = s.index('</head><body>', i)
out[H][0] = s[:i] + s[j:]

M = load(os.path.join(web, 'js/play.main.js')); sub(M, 'town3d.html?v=444', 'town3d.html?v=445')
P = load(os.path.join(web, 'play.html')); sub(P, 'js/play.main.js?v=542', 'js/play.main.js?v=543'); sub(P, 'play.css?v=428', 'play.css?v=429'); sub(P, 'var CUR = 542;', 'var CUR = 543;')
V = load(os.path.join(web, 'ver.json')); sub(V, '542', '543')

for p, (s, crlf, bom) in out.items():
    if crlf: s = s.replace('\n', '\r\n')
    open(p, 'wb').write((b'\xef\xbb\xbf' if bom else b'') + s.encode('utf-8'))
print('S377 OK')
